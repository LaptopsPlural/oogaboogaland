import test from "node:test";
import assert from "node:assert/strict";
import { blackjack } from "../src/games/blackjack.js";
import { createGameSummaries } from "../src/game-summaries.js";
import { memoryBank } from "../src/games/poker-bank.js";

const R = globalThis.BL.blackjackRules;
const ace = 12, ten = 8, seven = 5, six = 4, nine = 7, two = 0;
const deal = (cards, stack = 100, stake = 10) => {
  const game = R.create();
  game.join(0, "Ooga", false, stack);
  assert.ok(game.bet(0, stake, 1));
  // Arrange the private shoe in deal order. Every decision and settlement goes through the shared engine.
  const record = game.dump();
  record.deck = cards.slice().reverse(); game.restore(record);
  game.step(game.state.due);
  return game;
};
const finish = game => {
  for (let i = 0; i < 32 && game.state.phase !== "result"; i++) game.step(game.state.due);
  assert.equal(game.state.phase, "result");
  return game.state.seats[0];
};

test("natural blackjack pays 3:2, two naturals push, and a soft 17 stands", () => {
  assert.equal(finish(deal([ace, ten, ten, nine])).stack, 115);
  assert.equal(finish(deal([ace, ten, ten, ace])).stack, 100);
  const game = deal([ten, ace, seven, six, two]);
  assert.deepEqual(game.snapshot().dealer, [ace, null]);
  assert.ok(!("deck" in game.snapshot()));
  assert.deepEqual(finish(game).hands.map(h => [h.outcome, h.paid]), [["Push", 10]]);
  assert.deepEqual(game.snapshot().dealer, [ace, six]);
});

test("split aces get a single card and ordinary odds; doubles need funds and stop after one card", () => {
  const split = deal([ace, ten, ace, nine, ten, ten]);
  assert.ok(split.act(0, "split", 5100));
  assert.equal(split.state.phase, "dealer");
  assert.deepEqual(finish(split).hands.map(h => [h.outcome, h.paid]), [["Win", 20], ["Win", 20]]);
  const game = deal([seven, ten, seven, seven, two, two, ten, ten]);
  assert.ok(game.act(0, "split", 5200));
  assert.ok(!game.snapshot().actions.includes("split"));
  assert.ok(game.act(0, "double", 5300));
  assert.ok(game.act(0, "double", 5400));
  assert.equal(finish(game).stack, 140);
  const short = deal([six, ten, six, nine, ten], 10);
  assert.deepEqual(short.snapshot().actions, ["hit", "stand"]);
  assert.equal(short.act(1, "hit", 5500), false);
  assert.ok(short.act(0, "hit", 5500));
  assert.equal(finish(short).stack, 0);
});

test("the dealer draws below 17, multiple aces soften, and bets use whole-chip payouts", () => {
  const game = deal([ten, ten, nine, six, ten]);
  assert.equal(game.leave(0), false);
  assert.equal(finish(game).stack, 110);
  assert.deepEqual(game.state.dealer, [ten, six, ten]);
  assert.equal(R.score([ace, ace, ace, nine]), 12);
  assert.equal(R.totalLabel([ace,six]), "7 / 17");
  assert.equal(R.totalLabel([ace,ace,six]), "8 / 18");
  assert.equal(R.totalLabel([ace,six,ten]), "17");
  assert.equal(R.totalLabel([ace,ten]), "21");
  assert.equal(R.totalLabel([ten,ten,six]), "26");
  const table = R.create();
  table.join(0, "Ooga", false, 30);
  for (const amount of [0, -2, 3, 9.5, 32, 1002]) assert.equal(table.bet(0, amount, 1), false);
  table.bet(0, 12, 100); table.bet(0, 20, 101);
  assert.equal(table.state.seats[0].stack, 10);
  assert.equal(table.state.due, 4100);
});

test("cash-out across a restart settles once and the same chips can fund a poker seat", () => {
  const name = "blackjack:blackjack-1:v1", account = { id: 7, login: "seven", display: "Seven" };
  const host = blackjack.create(10, {}, name), bank = memoryBank();
  host.join(account, 10); host.message(account, { t: "sit", seat: 0 }, 20);
  const [buy] = host.jobs();
  assert.equal(buy.venue, name);
  host.ran(buy, bank.run(buy), 30);
  const v = host.stateFor(account).game.version;
  host.message(account, { t: "bet", n: 10, v }, 40);
  host.message(account, { t: "bet", n: 20, v }, 50);
  assert.equal(host.stateFor(account).game.seats[0].wager, 10);
  const stored = host.save(), again = blackjack.create(80, {}, name);
  again.restore(stored, 80); again.join(account, 80);
  again.message(account, { t: "leave" }, 90);
  let cash;
  for (let i = 0; i < 40 && !cash; i++) {
    again.step(again.wakeAt());
    for (const j of again.jobs()) {
      if (j.t === "cash") cash = j;
      else again.ran(j, bank.run(j), 100 + i);
    }
  }
  assert.ok(cash && [990, 1000, 1010, 1015].includes(cash.stack));
  const restart = blackjack.create(150, {}, name);
  restart.restore(again.save(), 150);
  bank.run(cash);
  const [retry] = restart.jobs();
  assert.deepEqual(retry, cash);
  restart.ran(retry, bank.run(retry), 160);
  assert.equal(bank.wallets.get(7).chips, cash.stack);
  assert.deepEqual(bank.wallets.get(7).play, {});
  assert.equal(bank.run({ ...buy, venue: "poker:table-1:v1", sid: "poker-seat", hold: 0, want: cash.stack }).got, cash.stack);
});


test("a round that brings a player to 10,000 unlocks it though the database is away, they lose chips after and the table restarts", () => {
  const name = "blackjack:blackjack-1:v1", account = { id: 9, login: "birch" }, bank = memoryBank(new Map([[9, { chips: 9500, play: {}, free: 0, unlocked: 0 }]]));
  const host = blackjack.create(10, {}, name);
  host.join(account, 10); host.message(account, { t: "sit", seat: 0 }, 20);
  for (const j of host.jobs()) host.ran(j, bank.run(j, 30), 30);
  host.message(account, { t: "bet", n: 100, v: host.stateFor(account).game.version }, 40);
  let hold;
  for (let i = 0; i < 60 && !hold; i++) { host.step(host.wakeAt()); hold = host.jobs().find((j) => j.t === "hold"); }
  assert.equal(hold.ends.at(-1)[1], hold.hold, "what the round left them with, never answered");
  // The round as a win of 600, then all but 50 lost, and the table started again.
  const stored = JSON.parse(JSON.stringify(host.save()));
  Object.assign(stored.people[0], { kept: 50, ends: [[4000, 1600], [4500, 50]] }); stored.game.seats[0].stack = 50;
  const again = blackjack.create(5000, {}, name);
  again.restore(stored, 5000); again.join(account, 5000); again.message(account, { t: "leave" }, 5010);
  for (let i = 0; i < 60 && Object.keys(bank.wallets.get(9).play).length; i++) { again.step(again.wakeAt()); for (const j of again.jobs()) again.ran(j, bank.run(j, 6000 + i), 6000 + i); }
  assert.deepEqual([bank.wallets.get(9).unlocked, bank.wallets.get(9).chips], [1, 8550]);
});

test("friends can place their first wagers together without accepting a stale amendment or prior round", () => {
  const host = blackjack.create(0, {}, "blackjack:blackjack-2:v1"), bank = memoryBank();
  const players = [{ id: 21, login: "cedar" }, { id: 22, login: "juniper" }];
  for (const [i, p] of players.entries()) {
    host.join(p, 0); host.message(p, { t: "sit", seat: i+2 }, 1);
    const [buy] = host.jobs(); host.ran(buy, bank.run(buy), 2);
  }
  const s = host.stateFor(players[0]).game;
  const wager = (n, round) => blackjack.parse({ t: "bet", n, v: s.version, round });
  host.message(players[0], wager(10, s.round), 3);
  host.message(players[1], wager(50, s.round+1), 3);
  assert.equal(host.stateFor(players[1]).game.seats[3].wager, 0);
  host.message(players[1], wager(50, s.round), 4);
  host.message(players[1], wager(100, s.round), 5);
  const seats = host.stateFor(players[0]).game.seats;
  assert.deepEqual(seats.slice(2,4).map(p => [p.wager,p.stack]), [[10,990],[50,950]]);
});

test("a hit or stand carries its accepted seat and revision, including after a restart", () => {
  const game = deal([two, ten, two, seven, two]);
  assert.equal(game.snapshot().signal, null);
  assert.ok(game.act(0, "hit", 6000));
  const signal = game.snapshot().signal;
  assert.deepEqual(signal, {seat:0, action:"hit", seq:game.state.version});
  assert.equal(game.act(1, "stand", 6100), false);
  const resumed = R.create(); resumed.restore(game.dump());
  assert.deepEqual(resumed.snapshot().signal, signal);
  assert.ok(resumed.act(0,"stand",7000));
  assert.deepEqual(resumed.snapshot().signal,{seat:0,action:"stand",seq:signal.seq+1});
});

test("joining beside a friend rechecks the seat and a neighbouring opening at the host", () => {
  const host = blackjack.create(0,{}, "blackjack:blackjack-2:v1");
  const alice = {id:8, login:"alice", display:"Alice"}, bob = {id:9,login:"bob",display:"Bob"};
  host.join(alice,0); host.join(bob,0);
  host.message(alice,{t:"sit",seat:2},1);
  const seat = host.summary(2,true).seats[2];
  assert.equal(typeof seat.person,"string"); assert.notEqual(seat.person,host.save().people[0].sid); assert.equal(seat.login,"alice");
  assert.equal(host.summary(2).seats[2].name,"Player 3");
  assert.equal(host.summary(2).seats[2].person,undefined);
  const restored=blackjack.create(2,{},"blackjack-1"), saved=structuredClone(host.save());
  restored.restore(saved,2); assert.equal(restored.summary(2,true).seats[2].person,seat.person);
  delete saved.people[0].token; restored.restore(saved,2);
  assert.match(restored.summary(2,true).seats[2].person,/^[a-f0-9-]{36}$/);
  assert.equal(host.stateFor({id:-1,watcher:true}).game.seats[2].person,undefined);
  assert.equal(blackjack.parse({t:"sit",seat:3,open:true,friend:alice.id,pair:true}),null);
  const request = j => blackjack.parse({t:"sit",seat:j,open:true,friend:seat.person,pair:true});
  host.message(bob,request(6),3);
  assert.equal(host.stateFor(bob).seat,-1);
  host.message(bob,request(1),4);
  assert.equal(host.stateFor(bob).seat,-1);
  host.message(bob,request(3),5);
  assert.equal(host.stateFor(bob).seat,3);
  const charlie = {id:10,login:"charlie"};
  host.join(charlie,6); host.message(charlie,request(3),7);
  assert.equal(host.stateFor(charlie).seat,-1);
  assert.equal(host.stateFor(bob).seat,3);
  const ends = [null,{},null,null,null,{}, {person:8}];
  assert.equal(R.fits(ends,0,8),false);
  assert.equal(R.fits(ends,0,0,true),false);
});

test("the named directory authenticates and limits each caller before reusing its separate edge entry", async () => {
  const entries = new Map(), waits = [];
  const cache = { match: async k => entries.get(k.url)?.clone(), put: async (k,r) => entries.set(k.url,r) };
  let id = 0, reads = 0, limited = false;
  const handle = createGameSummaries(() => cache, async () => id && { player:{id} });
  const env = { GAME_LIMITER:{limit:({key}) => { assert.equal(key,"seating:"+id); return {success:!limited}; }},
    GAMES:{idFromName:n=>n,get:()=>({summary:(_name,named)=>{ reads++; return {named}; }})} };
  const read = async (query="?seating=1") => {
    const url = new URL("https://island.example/api/games/blackjack"+query);
    const response = await handle(new Request(url),env,url,{waitUntil:p=>waits.push(p)});
    await Promise.all(waits);
    return response;
  };
  assert.equal((await read()).status,401); assert.equal(reads,0);
  for (id of [1,2]) {
    const response = await read();
    assert.equal(response.headers.get("cache-control"),"private, no-store");
    assert.equal((await response.json()).venues["blackjack-1"].named,true);
    assert.equal(reads,R.TABLES);
  }
  limited=true; assert.equal((await read()).status,429);
  id=0; assert.equal((await read()).status,401);
  const publicRead=await read("");
  assert.equal((await publicRead.json()).venues["blackjack-1"].named,false);
  assert.equal(reads,2*R.TABLES);
});
