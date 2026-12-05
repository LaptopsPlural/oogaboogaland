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
const rules = { min: 10, max: 1000, stack: 1000, act: 30, pace: 15, bots: 2 };
// The host chooses the rules, then everyone seated draws their chips.
const open = (host, p, bank, at, more) => {
  const settle = () => { for (let l = host.jobs(); l.length; l = host.jobs()) for (const j of l) host.ran(j, bank.run(j, at), at); };
  settle(); host.message(p, blackjack.parse({ t: "setup", ...rules, ...more }), at);
  const jobs = host.jobs();
  for (const j of jobs) host.ran(j, bank.run(j, at), at);
  settle(); return jobs.find(j => j.t === "buy");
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
  assert.deepEqual(short.snapshot().actions, ["hit", "stand", "surrender"]);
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
  const buy = open(host, account, bank, 30);
  assert.equal(buy.venue, name);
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
  open(host, account, bank, 30);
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
    if (!i) open(host, p, bank, 2); else { const [buy] = host.jobs(); host.ran(buy, bank.run(buy), 2); }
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

test("the first to sit hosts: nothing is bet and no chips drawn until they choose the rules, which then hold", () => {
  const host = blackjack.create(0, {}, "blackjack:blackjack-3:v1"), bank = memoryBank(new Map([[31, { chips: 6000, play: {}, free: 0, unlocked: 0 }]]));
  const ash = { id: 31, login: "ash" }, elm = { id: 32, login: "elm" }, s = p => host.stateFor(p);
  for (const p of [ash, elm]) host.join(p, 0);
  host.message(ash, { t: "sit", seat: 2 }, 1); for (const j of host.jobs()) host.ran(j, bank.run(j, 1), 1);
  assert.deepEqual([s(ash).setup.host, s(ash).setup.awaiting, s(ash).game.seats[2].stack, s(ash).purse], [true, true, 0, 6000]);
  host.message(ash, blackjack.parse({ t: "bet", n: 10, v: s(ash).game.version, round: 0 }), 2);
  assert.equal(s(ash).game.seats[2].wager, 0);
  assert.equal(blackjack.parse({ t: "setup", ...rules, min: 15 }), null);
  open(host, elm, bank, 3); assert.equal(s(elm).setup.awaiting, true, "only the host chooses");
  open(host, ash, bank, 3, { min: 50, max: 500, stack: 5000, bots: 4 });
  const state = s(ash).game;
  assert.deepEqual([state.seats[2].stack, state.seats.filter(p => p?.bot).length, state.rules.min], [5000, 4, 50]);
  const bet = n => { host.message(ash, blackjack.parse({ t: "bet", n, v: s(ash).game.version, round: 0 }), 4); return s(ash).game.seats[2].wager; };
  assert.deepEqual([bet(10), bet(600), bet(500)], [0, 0, 500]);
  // Rules changed during a round wait for it to end.
  host.message(ash, blackjack.parse({ t: "setup", ...rules, min: 20 }), 5);
  assert.deepEqual([s(ash).game.rules.min, s(ash).setup.next], [50, true]);
});

test("a host who keeps others waiting hands the choice on, and an empty table forgets its rules", () => {
  const host = blackjack.create(0, {}, "blackjack:blackjack-3:v1"), bank = memoryBank();
  const ash = { id: 41, login: "ash" }, elm = { id: 42, login: "elm" };
  const pay = at => { for (let l = host.jobs(); l.length; l = host.jobs()) for (const j of l) host.ran(j, bank.run(j, at), at); };
  for (const [i, p] of [ash, elm].entries()) { host.join(p, 0); host.message(p, { t: "sit", seat: 2 + i }, 10); pay(10); }
  host.step(60009); assert.equal(host.stateFor(ash).setup.host, true);
  host.step(60010); assert.deepEqual([host.stateFor(ash).setup.host, host.stateFor(elm).setup.host], [false, true]);
  open(host, elm, bank, 60020, { min: 100 });
  host.message(elm, { t: "leave" }, 60030); pay(60030);
  assert.deepEqual([host.stateFor(ash).setup.host, host.stateFor(ash).game.rules.min], [true, 100]);
  host.message(ash, { t: "leave" }, 60040); pay(60040);
  assert.deepEqual([host.stateFor(ash).game.rules.min, host.save()], [10, null]);
});

test("a player who stands up mid-round and sits back down can bet again", () => {
  const host = blackjack.create(0, {}, "blackjack:blackjack-4:v1"), bank = memoryBank(), oak = { id: 51, login: "oak" };
  const pay = at => { for (let l = host.jobs(); l.length; l = host.jobs()) for (const j of l) host.ran(j, bank.run(j, at), at); };
  host.join(oak, 0); host.message(oak, { t: "sit", seat: 3 }, 1); open(host, oak, bank, 2);
  const bet = at => { const s = host.stateFor(oak); host.message(oak, { t: "bet", n: 10, v: s.game.version, round: s.game.round }, at); return host.stateFor(oak).game.seats[3].wager; };
  assert.equal(bet(3), 10);
  host.message(oak, { t: "leave" }, 4); host.message(oak, { t: "sit", seat: 3 }, 5);
  assert.deepEqual([host.stateFor(oak).seat, host.stateFor(oak).leaving], [3, false]);
  for (let at = 4100, k = 0; k < 400 && !(host.stateFor(oak).game.phase === "bets" && host.stateFor(oak).game.round); k++, at += 500) { host.step(at); pay(at); }
  assert.equal(bet(90000), 10);
  // Back while the last sitting is still being paid in: seated again as soon as it is.
  const again = blackjack.create(0, {}, "blackjack:blackjack-4:v1"); again.join(oak, 0);
  again.message(oak, { t: "sit", seat: 3 }, 1); open(again, oak, bank, 2); again.message(oak, { t: "leave" }, 3);
  again.message(oak, { t: "sit", seat: 3 }, 4);
  for (let l = again.jobs(); l.length; l = again.jobs()) for (const j of l) again.ran(j, bank.run(j, 5), 5);
  assert.equal(again.stateFor(oak).seat, 3);
});

test("chips that come home from another table can be drawn at a seat that had none of them", () => {
  const bank = memoryBank(new Map([[61, { chips: 1000, play: {}, free: 1000, unlocked: 0 }]])), fir = { id: 61, login: "fir" };
  bank.run({ t: "buy", id: 61, venue: "poker:table-1:v1", sid: "poker-seat", op: 1, hold: 0, want: 1000 });
  const host = blackjack.create(0, {}, "blackjack:blackjack-6:v1");
  host.join(fir, 0); host.message(fir, { t: "sit", seat: 3 }, 1); open(host, fir, bank, 2);
  const s = () => host.stateFor(fir);
  assert.deepEqual([s().game.seats[3].stack, s().purse, s().afar], [0, 0, 1000]);
  bank.run({ t: "cash", id: 61, venue: "poker:table-1:v1", sid: "poker-seat", op: 1, stack: 1000 });
  host.message(fir, { t: "refill" }, 3); for (const j of host.jobs()) host.ran(j, bank.run(j, 4), 4);
  assert.deepEqual([s().game.seats[3].stack, s().afar], [1000, 0]);
});

test("a shoe of six decks is dealt hand after hand and shuffled only once its cut card is out", () => {
  const game = R.create(); let now = 1000, shoes = 1, hands = 0;
  game.join(0, "Ooga", false, 1e6, now); game.setBots(5, i => "Ooga " + i);
  assert.ok(game.state.ready - now > R.SHUFFLE_S * 1000);
  game.bet(0, 10, now); game.botsBet(now);
  assert.ok(game.state.due >= game.state.ready, "nothing is dealt before the shuffle is done");
  for (let last = game.snapshot().shoe.left; hands < 60; hands++) {
    game.step(now = game.state.due);
    while (game.state.phase !== "bets") { const s = game.snapshot(); if (s.turn === 0) game.act(0, "stand", now); else game.step(now = s.due); }
    const s = game.snapshot();
    if (s.shoe.n === shoes) {
      assert.ok(s.shoe.left < last && s.shoe.left > game.state.cut, "the shoe carries over");
    } else {
      assert.equal(s.shoe.n, ++shoes); assert.ok(last - s.shoe.left < 0); assert.equal(s.shoe.left, R.SHOE - 1);
    }
    last = s.shoe.left;
    game.bet(0, 10, now); game.botsBet(now);
  }
  assert.ok(shoes > 3 && shoes < 12, shoes + " shoes in 60 hands");
});

test("a shoe played to its last card finishes the round from the cards already played", () => {
  const game = R.create(); game.join(0, "Ooga", false, 1000); game.bet(0, 10, 1);
  const record = game.dump(); record.deck = [six, seven, ten, ten, six, seven].reverse(); game.restore(record);
  game.step(game.state.due);
  assert.ok(game.act(0, "hit", 5000)); if (game.state.phase === "players") game.act(0, "hit", 6000);
  finish(game);
  const on = [...game.state.dealer, ...game.state.seats[0].hands[0].cards], all = [...on, ...game.state.deck];
  for (let c = 0; c < 52; c++) assert.ok(all.filter(x => x === c).length <= 6);
});

test("the first decision waits for the dealer to look under an ace or a ten", () => {
  const due = up => deal([nine, up, ten, six]).state.due;
  assert.equal(due(ten) - due(nine), R.PEEK_S * 1000);
  const game = deal([nine, ace, ten, six]);
  assert.equal(game.state.phase, "insurance"); assert.equal(game.state.due - game.state.dealt, 10000);
  game.step(game.state.due); assert.equal(game.state.due - game.state.dealt - 10000 - game.state.rules.act * 1000, R.PEEK_S * 1000);
});

test("insurance pays 2 to 1 under a dealer blackjack, is even money on a player's own, and is lost otherwise", () => {
  const insured = deal([ten, ace, nine, ten]);
  assert.deepEqual(insured.snapshot().dealer, [ace, null]); assert.deepEqual(insured.snapshot().seats[0].hands[0].cards, [ten, nine]);
  assert.ok(insured.act(0, "insure", 5000)); assert.equal(insured.state.seats[0].stack, 85);
  insured.step(insured.state.due); assert.equal(insured.state.phase, "result"); assert.equal(insured.state.seats[0].stack, 100);
  const even = deal([ace, ace, ten, ten]);
  even.act(0, "insure", 5000); even.step(even.state.due); assert.equal(even.state.seats[0].stack, 110);
  const lost = deal([ten, ace, nine, six, ten]);
  lost.act(0, "insure", 5000); lost.step(lost.state.due);
  assert.equal(lost.state.phase, "players"); assert.deepEqual(lost.snapshot().dealer, [ace, null]);
  assert.equal(finish(lost).stack, 105);
  const declined = deal([ten, ace, nine, six, ten]);
  declined.step(declined.state.due); assert.equal(declined.state.seats[0].insured, 0); assert.equal(finish(declined).stack, 110);
});

test("late surrender returns half, and pairs split again up to four hands", () => {
  const gave = deal([ten, ten, six, seven]);
  assert.ok(gave.act(0, "surrender", 5000)); assert.deepEqual(finish(gave).hands.map(h => [h.outcome, h.paid]), [["Surrender", 5]]);
  assert.equal(gave.state.dealer.length, 2, "no hand left to draw against");
  const eights = deal([six, ten, six, seven, six, six, six, ten, ten, ten], 1000);
  assert.ok(eights.act(0, "split", 5000)); assert.ok(eights.act(0, "split", 5100)); assert.ok(eights.act(0, "split", 5200));
  assert.equal(eights.state.seats[0].hands.length, 4); assert.ok(!eights.snapshot().actions.includes("split"));
  assert.deepEqual(eights.state.seats[0].hands.map(h => h.from), [undefined, 0, 0, 0]);
});

test("Perfect Pairs and 21+3 pay on the first cards, and their stakes are checked", () => {
  const C = (rank, suit) => suit * 13 + rank;
  assert.deepEqual(R.pairs(C(5, 2), C(5, 2)), ["Perfect pair", 25]); assert.deepEqual(R.pairs(C(5, 1), C(5, 2)), ["Coloured pair", 12]);
  assert.deepEqual(R.pairs(C(5, 0), C(5, 2)), ["Mixed pair", 6]); assert.equal(R.pairs(C(5, 0), C(6, 0)), null);
  assert.deepEqual(R.threes(C(12, 3), C(0, 3), C(1, 3)), ["Straight flush", 40]); assert.deepEqual(R.threes(C(4, 0), C(4, 1), C(4, 2)), ["Three of a kind", 30]);
  assert.deepEqual(R.threes(C(2, 1), C(9, 1), C(5, 1)), ["Flush", 5]); assert.equal(R.threes(C(11, 0), C(12, 1), C(0, 2)), null);
  const game = R.create(); game.join(0, "Ooga", false, 100);
  assert.equal(game.bet(0, 10, 1, [20, 0]), false); assert.ok(game.bet(0, 10, 1, [10, 10])); assert.equal(game.state.seats[0].stack, 70);
  const record = game.dump(); record.deck = [C(5, 2), C(9, 0), C(5, 2), C(2, 1), ten].reverse(); game.restore(record); game.step(game.state.due);
  assert.deepEqual(game.state.seats[0].extras.map(x => [x.kind, x.outcome, x.paid]), [["Perfect Pairs", "Perfect pair", 260], ["21+3", "Lose", 0]]);
  assert.equal(blackjack.parse({ t: "bet", n: 10, v: 1, sides: [10, 7] }), null);
  assert.deepEqual(blackjack.parse({ t: "bet", n: 10, v: 1, sides: [10, 0] }).sides, [10, 0]);
});
