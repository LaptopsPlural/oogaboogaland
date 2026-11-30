// The EntropyLab clean room's lessons: what each station's tool is, how it is used, its numbers and what the app itself
// says to watch for, a page each, painted in the app's own look (its dark page, serif headings, monospace values, and
// its three note colours: orange for a note, green for what is public or safe, red for what is private or dangerous).
// The words are EntropyLab's: every name, step, number and warning here is the app's own, from its source at
// github.com/OogaBoogaX/entropylab, so a visitor who opens the app finds what the lab taught. Nothing here derives,
// shows or stores a key: the lessons are text and drawings.
//
// `LESSONS[id]` is a station's lesson (`id` a bay's, or `offline` and `verify` for the lobby's two); `board(id)` is the
// object the HUD's board dialog pages through (hud.js `openBoard`), all of them painting the one canvas.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const SANS = '"Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif', SERIF = '"Iowan Old Style", Palatino, Georgia, serif', MONO = 'ui-monospace, "Cascadia Code", Menlo, Consolas, monospace';
  const INK = { bg: "#000000", surface: "#141414", raised: "#202020", fg: "#eeeeee", muted: "#a3a3a3", faint: "#737373", border: "#333333", accent: "#d8892b", orange: "#ff9900", red: "#ff4438", green: "#26b54c", blue: "#3b9eff", warn: "#c9a44a" };
  const TONE = { note: [INK.accent, "Note"], safe: [INK.green, "Do this"], danger: [INK.red, "Warning"] };
  const TABS = ["What it is", "How to use it", "The numbers", "Stay safe"];
  const SITE = [{ href: "https://entropylab.online", label: "Open EntropyLab" }, { href: "https://github.com/OogaBoogaX/entropylab", label: "Source on GitHub" }];

  // A lesson: its station's number and name, the app's own name for the tool, and four pages. A page is a heading,
  // its paragraphs (`say`) or numbered steps (`steps`), a side card of labelled values (`rows`) or a drawing
  // (`draw`), and the note at its foot: [tone, words].
  const L = (number, name, app, pages) => ({ number, name, app, pages });
  const LESSONS = {
    entropy: L("01", "Bring your own entropy", "Dice rolls · Cards · Number bases", [
      { head: "The lab makes nothing random for you", say: ["EntropyLab is a calculator, not a key generator. It has no generate button. You bring the randomness: real dice, a shuffled deck of cards, or coin flips.", "The app turns what you bring into a seed phrase and shows its working, so you can check every step by hand."],
        rows: [["Dice rolls", "roll a real die, enter each face"], ["Cards", "shuffle a deck, enter each card"], ["Number bases", "coin flips as 0 and 1"]], note: ["note", "It does not generate entropy for you. Nothing leaves this page."] },
      { head: "Rolling a seed phrase", steps: ["Choose Dice rolls, then the Seed phrase length.", "Roll a real die. Enter each face with the keys or the 1 to 6 pad.", "Watch the counter climb toward the recommended rolls.", "Open Die Distribution to see how often each face came up.", "Press Derive Key."],
        rows: [["12 words", "128 bits · 50 rolls"], ["15 words", "160 bits · 62 rolls"], ["18 words", "192 bits · 75 rolls"], ["21 words", "224 bits · 87 rolls"], ["24 words", "256 bits · 100 rolls"]], note: ["note", "The console in this bay rolls five dice each time you press it. Watch the bits add up."] },
      { head: "Count the bits", say: ["One roll of a fair die is worth about 2.58 bits. So 50 rolls give about 129 bits and 100 rolls about 258.", "Ninety-nine rolls would fall just short of 256, which is why the app asks for 100.", "A shuffled deck is about 225.6 bits. For 24 words: deal all 52 cards, shuffle again, deal 6 more."], draw: "dice", note: ["note", "Coin flips are Number bases, Binary: one 0 or 1 for each flip, 256 of them for 24 words."] },
      { head: "What the numbers cannot tell you", say: ["A short list of rolls is weak however it is hashed. Hashing adds no entropy.", "The fairness panel counts faces only. It cannot prove a die is fair, and it cannot see a pattern.", "The bits shown are what the input could hold, not proof that it was random."], rows: [["Under the recommendation", "Use only for testing"], ["Fairness panel", "checks face counts only"], ["Its own example", "123456 repeated looks balanced"]], note: ["danger", "Use only for testing until the recommendation is met."] }
    ]),
    seed: L("02", "Seed phrase", "Seed phrase · Passphrase · Fingerprint", [
      { head: "For a phrase you already hold", say: ["This station checks every word and the checksum of a seed phrase, then derives the wallet, so you can compare it with your real one.", "The words come from one list of 2,048. Each word stands for 11 bits, and the last word carries the checksum."], rows: [["Word list", "2,048 English words"], ["Each word", "11 bits"], ["Lengths", "12, 15, 18, 21 or 24 words"], ["Checksum", "entropy bits ÷ 32"]], note: ["note", "The vials round this bay are that list: 2,048 of them, one a word."] },
      { head: "Checking a phrase", steps: ["Choose Direct word entry or BIP39 word numbers.", "Type or paste the words.", "With one word missing, pick it from Valid final word.", "Read the status: Checksum valid · ready to derive.", "Add the passphrase if the wallet uses one. Press Derive Key."], rows: [["Word numbers", "1 through 2048"], ["12 words", "128 final-word choices"], ["24 words", "8 final-word choices"]], note: ["note", "The same field accepts a pasted extended key in place of words."] },
      { head: "Bits become words", say: ["The entropy is cut into groups of 11 bits. Each group is a number, and the number picks a word.", "A passphrase is stretched in with the words: 2,048 rounds make the seed. A different passphrase makes a different wallet, with its own Master fingerprint."], draw: "words", note: ["note", "Master fingerprint: Base seed, then With passphrase. Work the console in this bay through its steps and watch it change."] },
      { head: "A valid phrase is not the right phrase", say: ["The checksum catches most typing mistakes. It cannot tell you that the phrase is yours.", "Every passphrase works. A mistyped one gives no error, only a different, empty wallet.", "Some hardware wallets cannot restore a passphrase longer than 50 characters."], rows: [["Passphrase", "not on the recovery sheet"], ["Wrong passphrase", "no warning, another wallet"], ["Check with", "the fingerprint on your signer"]], note: ["danger", "A passing checksum does not confirm this is the seed you intended."] }
    ]),
    privkey: L("03", "Private key", "Private key · Secure entry · Scan QR", [
      { head: "One key, on its own", say: ["This station decodes a single private key and shows its public keys and its addresses.", "A single key is not a seed. It has no words, and it makes no other addresses."], rows: [["WIF", "the usual wallet format"], ["Private key hex", "64 characters"], ["Mini key", "starts with S"], ["Brain wallet", "text hashed into a key"]], note: ["note", "Secure entry keeps a secret out of ordinary text boxes while you type it."] },
      { head: "Decoding a key", steps: ["Choose the Private key format.", "Enter the key. Read the validity line as you type.", "Press Derive Key.", "Or press Scan QR: a SeedQR or a WIF goes straight into Secure entry.", "Compare the address with the one you expect."], rows: [["WIF, mainnet", "starts 5, K or L"], ["WIF length", "51 or 52 characters"], ["Mini key", "22, 26 or 30 characters"]], note: ["note", "Secure entry is off on every load, and is never saved."] },
      { head: "Why a brain wallet is under glass", say: ["A brain wallet turns a sentence you remember into a key with one fast hash.", "People choose sentences other people can guess, and a computer can try billions of them. The key is only as strong as the sentence."], rows: [["The hash", "SHA-256, unsalted and fast"], ["Its strength", "the entropy of the text"], ["HD output", "always 24 words"]], note: ["danger", "Brain wallets are dangerous. Humans pick guessable phrases."] },
      { head: "Fewer copies of a secret", say: ["Scanning cannot tell where a QR came from. If it is not from your own backup, it derives someone else's wallet.", "A photo of a secret's QR is a copy of the secret.", "Secure entry limits the copies made while you type. The secret still exists in memory."], rows: [["A WIF seen or copied", "can spend that address"], ["A photo of the QR", "a copy of the secret"]], note: ["danger", "Anyone who sees or copies a WIF can spend what that address holds."] }
    ]),
    keys: L("04", "Key Station", "Create. Derive. Verify.", [
      { head: "Create. Derive. Verify.", say: ["You bring randomness or a secret you already hold. The Key Station turns it into a seed phrase, a wallet fingerprint, extended keys and addresses.", "One seed gives many addresses. The results are split in two: what is safe to share, and what can spend."], rows: [["Wallet identity", "fingerprint and LifeHash"], ["Recovery material", "words, seed, root key"], ["Addresses", "receive and change"], ["Watch-only exports", "see, never spend"]], note: ["note", "The vessels in this bay are a seed train, one for each part of the Derivation path: one small culture grown on into many."] },
      { head: "Deriving a key", steps: ["Pick the Derivation method.", "Pick the Seed phrase length.", "Enter the entropy for that method.", "Add a Passphrase if you use one.", "Pick the Script type and check the Derivation path.", "Press Derive Key."], rows: [["Legacy", "purpose 44"], ["Nested SegWit", "purpose 49"], ["Native SegWit", "purpose 84"], ["Taproot", "purpose 86"]], note: ["note", "Later: Edit Input, Update Existing Key, or Clear Current Key."] },
      { head: "One seed, many addresses", say: ["The Derivation path says where in the tree each address lives. The default is Native SegWit, account 0.", "By default the station shows 10 receive and 10 change addresses. Wallets look about 20 unused addresses ahead."], draw: "tree", note: ["note", "Default path: m/84'/0'/0'/{0-1}/{0-9}"] },
      { head: "Public parts and private parts", say: ["A watch-only export cannot spend. It still shows the whole account's history and balance, so treat it as private.", "Recovery values can recreate the wallet and spend from it. They stay hidden until you flip one switch."], rows: [["Private data", "hidden until revealed"], ["Reveal", "only offline, air-gapped"], ["Hidden again", "after 5 idle minutes"]], note: ["safe", "Verify the first selected address on another trusted wallet or signing device before accepting bitcoin."] }
    ]),
    multisig: L("05", "MS Station", "Build a watch-only multisig", [
      { head: "A wallet that needs more than one key", say: ["The MS Station combines several people's public keys into one shared wallet. It takes m of the n signatures to spend.", "What it builds can watch and receive, never spend, so every signer can check it before any coins arrive."], rows: [["Quorum", "m of n"], ["Default", "2 of 3"], ["Most co-signers", "15"], ["This screen", "displays no private keys"]], note: ["note", "The three key posts in this bay are co-signers. Turn two and the valve opens."] },
      { head: "Building a multisig", steps: ["Set the Quorum with the m and n sliders.", "Choose the Script type and the Key order.", "Fill each Co-signer card: paste, pick a key, or Scan xpub QR.", "Press Derive Multisig.", "Check address 0 on every signer.", "Print or save the policy sheet and the backups."], rows: [["Example", "wsh(sortedmulti(2, …))"], ["Key origin", "[fingerprint/48h/0h/0h/2h]"], ["Backup file", "wallet-backup.bip138"]], note: ["note", "Or paste a descriptor into Import existing multisig wallet."] },
      { head: "The descriptor is part of the backup", say: ["A multisig wallet is more than its seeds. To find the coins again you also need to know which keys share the wallet, in what order, and how many must sign.", "That recipe is the descriptor. Without it, m seeds are not enough."], draw: "quorum", note: ["note", "Keep the descriptor with every seed backup."] },
      { head: "What the backup can and cannot do", say: ["The station refuses a descriptor that carries private keys.", "Its encrypted backup holds the wallet's recipe, not its seeds, and anyone with one of the wallet's xpubs can open it."], rows: [["Encrypted backup", "is not a seed backup"], ["It can", "rebuild the watch-only wallet"], ["It cannot", "spend coins"]], note: ["safe", "Verify the first selected address on every signing device before accepting bitcoin."] }
    ]),
    psbt: L("06", "PSBT stations", "Inspector · Editor · Nonce Inspector", [
      { head: "See what's in a transaction", say: ["The PSBT Inspector opens an unsigned or signed transaction file and shows where the coins go, the fee and the signatures. It never signs.", "With your key loaded it marks the outputs that are yours, so a swapped change address stands out."], rows: [["PSBT Inspector", "read it before you sign"], ["PSBT Editor", "every field, editable"], ["Nonce Inspector", "check for nonce reuse"]], note: ["note", "The line in this bay carries a transaction past the inspector. Press the console to run one."] },
      { head: "Inspecting", steps: ["Paste the PSBT, Upload .psbt File, or Scan PSBT QR.", "Add your key, so your own outputs are marked.", "Press Inspect.", "Read the Overall line.", "Read each check: Completed, Problem found or Incomplete."], rows: [["All clear", "LISTED CHECKS COMPLETE"], ["Not enough to judge", "ANALYSIS INCOMPLETE"], ["Stop", "ISSUES FOUND"]], note: ["note", "For a fee bump, add your own copy of the original."] },
      { head: "Inputs, outputs, and what is left over", say: ["A transaction spends inputs and makes outputs. What the outputs do not claim is the fee.", "The inspector looks for your addresses across accounts 0 to 2, 50 receive and 50 change, in all four script types."], draw: "flow", note: ["note", "Amounts are the PSBT's own claims. They are not checked against the blockchain."] },
      { head: "A check that ran is not a promise", say: ["Completed means only that the named check ran. It does not prove the file's claims are true.", "Every signature holds a one-time number, a nonce. If a signer uses one twice, the private key can be worked out."], rows: [["Expected change, none shown", "do not sign"], ["A claimed path your key cannot make", "PSBT lies · do not sign"], ["A repeated nonce", "do not broadcast"]], note: ["danger", "If you expected change, do not sign."] }
    ]),
    lightning: L("07", "Lightning", "Decode an invoice · Derive a node key", [
      { head: "Read a payment request", say: ["Decode an invoice or offer unpacks a Lightning payment request into fields you can read: who you would pay, how much, and until when.", "It never pays, creates or sends anything."], rows: [["Decode", "BOLT11 invoice, BOLT12 offer"], ["Derive a node key", "from a node's backup words"]], note: ["note", "The instrument in this bay separates a sample into its parts, as Decode does an invoice."] },
      { head: "Decoding, and finding a node's key", steps: ["Paste the invoice, or Scan invoice or offer QR.", "Press Decode and read the fields.", "For a node: choose the Seed format.", "Enter the backup words and the passphrase.", "Press Derive node key, and compare the key with your node's."], rows: [["aezeed", "LND cipher seed, 24 words"], ["BIP-39", "LDK (ldk-node)"], ["hsm_secret", "Core Lightning"]], note: ["note", "The node key is the public identity other nodes see."] },
      { head: "What is in an invoice", say: ["The start of an invoice names its network. The rest carries the amount, a description, the payment hash, the node to pay, an expiry and route hints."], rows: [["lnbc", "Bitcoin, real coins"], ["lntb", "Testnet"], ["lntbs", "Signet"], ["lnbcrt", "Regtest"], ["LND node key", "m/1017'/coinType'/6'/0/0"]], note: ["note", "A network that does not match the page's is reported."] },
      { head: "Decoded is not verified", say: ["A BOLT12 offer's signature is not checked here, so it is never marked verified.", "An aezeed notices a wrong passphrase. A BIP-39 phrase cannot: it simply derives a different wallet."], rows: [["Node key", "a single key"], ["It is not", "a channel backup"], ["Root key revealed", "can spend the node's wallet"]], note: ["danger", "Single key. This is not a channel backup."] }
    ]),
    core: L("08", "Bitcoin Core", "Check a Bitcoin Core wallet", [
      { head: "A wallet file, checked against itself", say: ["This station opens a wallet.dat made by Bitcoin Core and re-checks every record in it against the others.", "It is about the file. It does not run a node, and it does not look at the blockchain."], rows: [["Reads", "descriptor wallets, Core 23 and later"], ["Checks", "every record against the rest"], ["Can add", "a descriptor, then save the file"]], note: ["note", "The freezers in this bay are the file's records: each one checked against its neighbours."] },
      { head: "Checking a wallet file", steps: ["Press Upload wallet.dat.", "Read Wallet verification.", "Add a descriptor if you need one.", "Press Download updated wallet.dat.", "Or Import into Key Station, derive there, and compare."], rows: [["All good", "ALL CHECKS PASSED"], ["Look closer", "PASSED WITH n WARNING(S)"], ["Stop", "n CHECK(S) FAILED"]], note: ["note", "File limit: 64 MiB."] },
      { head: "What gets checked", say: ["The network the file was made for, its version and flags, each descriptor's checksum and range, and every private key against its public key."], rows: [["Network", "the one the file was made for"], ["Descriptor", "checksum recomputed"], ["Keys", "private matched to public"], ["Records", "no duplicates, no orphans"]], note: ["note", "Exporting a wallet for Core from the Key Station, Wallet birthday sets where its rescan starts."] },
      { head: "Passed means the file agrees with itself", say: ["A pass says the records are consistent. It does not say the wallet is yours, or that it holds what you expect.", "Older Berkeley DB wallets are refused."], rows: [["After import", "press Derive Key there"], ["Then", "compare the fingerprint"], ["Before", "trusting any address"]], note: ["danger", "Passed means only that the file's records agree with each other."] }
    ]),
    bip85: L("09", "BIP-85 Station", "Child seeds from a parent key", [
      { head: "One parent, many children", say: ["BIP-85 makes separate child secrets from one parent key.", "The same parent and the same settings always give the same child. So one backup, the parent's, covers many wallets."], rows: [["Parent", "a key from this session"], ["Application", "what kind of child"], ["Index", "which child"], ["Child", "a seed, a key or a password"]], note: ["note", "The robot in this bay fills one well for each index. Ask for an index again at the family rack and the same child comes back."] },
      { head: "Deriving a child", steps: ["Pick a parent, or paste a root xprv.", "Choose the Application.", "Set the Index.", "Read the Path line.", "Press Derive Child Key and record the child.", "Press Clear Parent Key."], rows: [["BIP39 phrase", "application 39"], ["WIF", "2"], ["XPRV", "32"], ["HEX", "128169"], ["Password", "Base64 707764 · Base85 707785"]], note: ["note", "Children match COLDCARD's."] },
      { head: "The path names the child", say: ["Every child has a path. Change the application, the length or the index and you have a different child."], rows: [["Default path", "m/83696968'/39'/0'/24'/0'"], ["That is", "a 24-word phrase, index 0"], ["Index", "0 to 2,147,483,647"], ["COLDCARD's range", "0 to 9,999"]], note: ["note", "Write the index down with the child's purpose. The parent's backup does not remember it."] },
      { head: "The parent holds everything", say: ["Whoever has the parent can remake every child. The children are only as safe as the parent.", "A child left on the page stays available to the app's other stations until it is cleared."], rows: [["To remake a child", "parent, passphrase, application, index"], ["A leaked child", "does not reveal the parent"], ["A leaked parent", "reveals every child"]], note: ["danger", "Anyone with the parent seed, passphrase, application, and index can reproduce them."] }
    ]),
    privacy: L("10", "Privacy stations", "Silent Payments · BIP-47 payment codes", [
      { head: "One address to publish, a new one every time", say: ["A Silent Payment address is one reusable address you can publish. Each payment still lands on a fresh address on chain.", "A BIP-47 payment code does the same between two wallets that have exchanged codes."], rows: [["Silent Payments", "the SP Station"], ["BIP-47", "payment codes"], ["Both", "no chain, no network"]], note: ["note", "The hatches in this bay pass a parcel through without the two sides meeting."] },
      { head: "The SP Station", steps: ["Choose the Mode: Receive, Send or Verify.", "Pick a key. Set the network and the account.", "Receive: Derive silent payment address.", "Send: paste recipients and inputs, Compute taproot outputs.", "Verify: paste inputs and outputs, Scan pasted outputs."], rows: [["Address starts", "sp1q on mainnet"], ["Scan key", "m/352'/coin'/account'/1'/0"], ["Spend key", "m/352'/coin'/account'/0'/0"]], note: ["note", "The scan key finds your payments. Only the spend key can spend them."] },
      { head: "Payment codes", say: ["With BIP-47 you derive your own code, decode a contact's, and list the addresses the two of you share.", "The first payment to a new contact is announced by a notification transaction."], rows: [["Account path", "m/47'/0'/0'"], ["Addresses", "10 to a page"], ["Buttons", "Derive · Decode · Next 10 · Check"]], note: ["note", "It never builds, signs or broadcasts transactions, and it does not check the blockchain."] },
      { head: "What still shows", say: ["A Silent Payment label 0 is kept for change. Do not hand it out.", "A BIP-47 notification leaves a link on chain between the two wallets.", "A payment name is only written out here. The page never looks it up."], rows: [["Label 0", "reserved for change"], ["BIP-47 notification", "an on-chain link"], ["A receive key", "never share it"]], note: ["danger", "No chain. No network."] }
    ]),
    vanity: L("11", "Vanity", "Grind a vanity address", [
      { head: "An address that starts your way", say: ["Vanity searches for an address that begins with letters you choose.", "It makes no new key. It tries one passphrase or one account number after another on a key you already hold, and tells you which one gives the address."], rows: [["Passphrase grind", "tries passphrases"], ["Derivation grind", "tries account numbers"], ["New entropy", "none"]], note: ["note", "Each machine in this bay is a Worker. Press the console to start them grinding."] },
      { head: "Grinding", steps: ["Derive a key on the Keys tab.", "Pick it under Use an existing key.", "Choose the Mode and the Address type.", "Type the Custom chars in the Vanity Formula.", "Set the Workers. Press Start Grinding.", "Press Update Key on a match."], rows: [["Vanity Formula", "Prefix + Custom chars"], ["Counter alphabet", "a-z, A-Z, 0-9"], ["Default range", "1,000,000 candidates"]], note: ["note", "Matching is Bitcoin mainnet only."] },
      { head: "Every letter costs more", say: ["Each extra character you ask for multiplies the work: by about 32 for a Bech32 address, by about 58 for Base58.", "And every single try costs 2,048 rounds of stretching."], draw: "grind", note: ["note", "One Web Worker for each processor core."] },
      { head: "The match is a setting, not a secret", say: ["A vanity passphrase is a real BIP39 passphrase. Once you use the address, the seed words alone no longer recover the wallet.", "Write the passphrase or the account number down with the seed."], rows: [["Passphrase grind", "back up the passphrase too"], ["Derivation grind", "back up the account number"]], note: ["danger", "A vanity passphrase is a BIP39 passphrase: the seed words alone no longer recover the wallet."] }
    ]),
    journal: L("12", "Entropy Journal", "Notes · Keys · Session · End Session", [
      { head: "A notebook for one sitting", say: ["The Entropy Journal lives only in the page's memory. Nothing is saved unless you download it.", "Download one file to keep it. A password encrypts that file."], rows: [["Notes", "timestamped pages"], ["Keys", "the inputs that made each key"], ["Session", "a report and a log"], ["End Session", "wipe and close"]], note: ["note", "The console in this bay logs what each station was given. The autoclave is End Session: when you finish, everything is wiped."] },
      { head: "Keeping a journal", steps: ["Choose Create journal, with a password if you want one.", "Or Open backup, with its file and password.", "Work in Notes, Keys and Session.", "Press Download backup.", "Press End Session when you finish."], rows: [["Backup file", "entropylab-journal.json"], ["Notes", "up to 100 pages"], ["Debug log", "10,000 events"]], note: ["note", "Clear journal offers: Download backup first, Discard, or Cancel."] },
      { head: "Inputs, not results", say: ["Keys keeps what made each key: the rolls, the words, the path. It does not keep the results.", "To use a key again you derive it again from those inputs, so nothing is trusted just because it was in a file."], rows: [["Encryption", "AES-256-GCM"], ["Password stretch", "600,000 rounds"], ["End Session wipes with", "0x55, 0xAA, 0xFF, then zero"]], note: ["note", "Imported inputs must be derived again before use."] },
      { head: "The password is the only door", say: ["A journal password cannot be recovered. A blank one means anyone with the file can open it.", "Revealing the session report includes private recovery material. Treat it like a seed backup."], rows: [["Lost password", "the file stays shut"], ["Blank password", "the file is open to anyone"], ["Until you download", "it lives only in the page"]], note: ["danger", "Passwords cannot be recovered."] }
    ]),
    offline: L("00", "Run Offline", "Fully offline · Air-gapped", [
      { head: "Why you suit up", say: ["EntropyLab is one HTML file made to run on a computer that is cut off from every network. Nothing leaves the page.", "This lab is the same. You leave your things outside, suit up and pass the air shower, and nothing comes in with you."], rows: [["The file", "one HTML page, no installs"], ["The network", "none: connect to nothing"], ["The randomness", "yours"]], note: ["note", "Run Offline · Bring your own entropy"] },
      { head: "Before you trust a copy", steps: ["Download the file and its SHA256SUMS.txt.", "Compare the file's SHA-256 with the list.", "Check the signatures on the list.", "Take the file to the offline computer.", "Open it in a private window, with no extensions."], rows: [["The one rule", "check a file with tools outside that file"], ["Builds", "reproducible, byte for byte"]], note: ["note", "The Offline tag is the browser's own signal. It is not proof of an air gap."] },
      { head: "What you still have to trust", say: ["The computer and its browser. The copy of the file. And your own inputs: a key is only as random and as secret as what you typed."], rows: [["It is not", "a wallet"], ["It does not", "sign or broadcast"], ["It holds", "no funds"]], note: ["note", "End Session wipes the page when you finish. Then quit the browser and shut down."] },
      { head: "The app's own word on itself", say: ["EntropyLab is experimental and should be used only for testing and educational purposes.", "Memory clearing is best effort. Statistics cannot prove dice fair. A review does not prove there are no bugs."], rows: [["Status", "experimental"], ["Use it for", "testing and learning"]], note: ["danger", "Experimental software. Be sure you understand."] }
    ]),
    verify: L("13", "Verify", "OpenTimestamps proof", [
      { head: "A fingerprint tied to a block", say: ["A timestamp proof links a file's fingerprint to a Bitcoin block, which shows the file existed by then.", "This station checks that link offline, against a block header you paste in."], rows: [["Proof", "an .ots file"], ["You supply", "the block header"], ["It checks", "the path from file to header"]], note: ["note", "This is not how you check your download. Checksums and signatures are checked outside the app."] },
      { head: "Checking a proof", steps: ["Press Choose .ots file.", "Add the original file, or its digest.", "Paste the block header.", "Press Verify.", "Read the verdict."], rows: [["Match", "MATCHES SUPPLIED HEADER"], ["Nothing to compare", "HEADER REQUIRED"], ["Not anchored yet", "PENDING"]], note: ["note", "Proof up to 1 MiB. Original file up to 64 MiB."] },
      { head: "What is in a header", say: ["A block header is 80 bytes. The proof must lead to the Merkle root inside it."], rows: [["Header", "80 bytes"], ["Merkle root", "starts at byte 36"], ["Time", "at byte 68"], ["Supported steps", "SHA-256, RIPEMD-160, append, prepend"]], note: ["note", "A pending proof is not an anchored or confirmed timestamp."] },
      { head: "The header is your word", say: ["The station does not check that the header is real. It has no chain to check it against.", "Get the header from a source you trust, and from more than one."], rows: [["Chain membership", "not verified"], ["Proof-of-work", "not verified"]], note: ["danger", "A fabricated header would also pass."] }
    ])
  };

  // ---- painting -------------------------------------------------------------------------------------------------
  const W = 1280, H = 800;
  const wrap = (g, text, room) => {
    const out = [];
    let row = "";
    for (const word of text.split(" ")) {
      const next = row ? `${row} ${word}` : word;
      if (row && g.measureText(next).width > room) { out.push(row); row = word; } else row = next;
    }
    if (row) out.push(row);
    return out;
  };
  // The drawings: each fills the side card's box (x, y, w, h).
  const DRAW = {
    // Bits against rolls: a bar that fills to each length's line.
    dice: (g, x, y, w, h) => {
      const rows = [[12, 128, 50], [15, 160, 62], [18, 192, 75], [21, 224, 87], [24, 256, 100]], x0 = x + 28, room = w - 56, step = (h - 86) / rows.length;
      g.font = `600 17px ${SANS}`; g.fillStyle = INK.muted; g.textAlign = "left"; g.fillText("ROLLS NEEDED FOR EACH LENGTH", x0, y + 36);
      rows.forEach(([words, bits, rolls], i) => {
        const top = y + 58 + i * step;
        g.fillStyle = INK.border; g.fillRect(x0, top + 26, room, 12);
        g.fillStyle = i === 4 ? INK.orange : INK.accent; g.fillRect(x0, top + 26, room * rolls / 100, 12);
        g.fillStyle = INK.fg; g.font = `600 20px ${MONO}`; g.textAlign = "left"; g.fillText(`${words} words`, x0, top + 18);
        g.fillStyle = INK.muted; g.textAlign = "right"; g.fillText(`${rolls} rolls · ${bits} bits`, x0 + room, top + 18);
      });
    },
    // Three 11-bit groups and the words they pick, the checksum's bits marked on the last.
    words: (g, x, y, w, h) => {
      const x0 = x + 28, rows = [["00000000000", "1", "abandon"], ["00000000001", "2", "ability"], ["11111111111", "2048", "zoo"]], step = (h - 176) / rows.length;
      g.font = `600 17px ${SANS}`; g.fillStyle = INK.muted; g.textAlign = "left"; g.fillText("11 BITS · WORD NUMBER · WORD", x0, y + 36);
      rows.forEach(([bits, n, word], i) => {
        const top = y + 62 + i * step;
        for (let k = 0; k < 11; k++) { g.fillStyle = bits[k] === "1" ? INK.orange : INK.border; g.fillRect(x0 + k * 22, top, 18, 26); }
        g.fillStyle = INK.fg; g.font = `600 22px ${MONO}`; g.textAlign = "left"; g.fillText(`${n}`, x0 + 258, top + 21);
        g.fillStyle = INK.fg; g.font = `24px ${SERIF}`; g.fillText(word, x0 + 330, top + 21);
      });
      const top = y + h - 92;
      g.fillStyle = INK.muted; g.font = `600 17px ${SANS}`; g.fillText("THE LAST WORD OF 24", x0, top);
      for (let k = 0; k < 11; k++) { g.fillStyle = k < 3 ? INK.accent : INK.green; g.fillRect(x0 + k * 22, top + 14, 18, 26); }
      g.fillStyle = INK.muted; g.font = `18px ${SANS}`; g.fillText("3 bits yours, then 8 bits of checksum", x0, top + 68);
    },
    // The path as a tree: seed, account, the two branches, their addresses.
    tree: (g, x, y, w, h) => {
      const cx = x + w / 2, box = (bx, by, bw, label, tone) => { g.fillStyle = INK.surface; g.fillRect(bx - bw / 2, by, bw, 40); g.fillStyle = tone; g.fillRect(bx - bw / 2, by, 5, 40); g.fillStyle = INK.fg; g.font = `600 18px ${MONO}`; g.textAlign = "center"; g.fillText(label, bx + 2, by + 26); };
      const line = (ax, ay, bx, by) => { g.strokeStyle = INK.faint; g.lineWidth = 2; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax, (ay + by) / 2); g.lineTo(bx, (ay + by) / 2); g.lineTo(bx, by); g.stroke(); };
      const y0 = y + 26, gap = (h - 150) / 3;
      box(cx, y0, 210, "seed  m", INK.red);
      line(cx, y0 + 40, cx, y0 + gap); box(cx, y0 + gap, 260, "account  84'/0'/0'", INK.red);
      for (const s of [-1, 1]) {
        const bx = cx + s * w * 0.24;
        line(cx, y0 + gap + 40, bx, y0 + gap * 2); box(bx, y0 + gap * 2, 170, s < 0 ? "receive  /0" : "change  /1", INK.green);
        for (let k = 0; k < 10; k++) { g.fillStyle = INK.green; g.fillRect(bx - 82 + k * 17, y0 + gap * 3 + 4, 12, 26); }
        g.strokeStyle = INK.faint; g.beginPath(); g.moveTo(bx, y0 + gap * 2 + 40); g.lineTo(bx, y0 + gap * 3 + 4); g.stroke();
        g.fillStyle = INK.muted; g.font = `17px ${SANS}`; g.textAlign = "center"; g.fillText("addresses 0 to 9", bx, y0 + gap * 3 + 54);
      }
    },
    // Three keys into one wallet: two lit, the wallet open.
    quorum: (g, x, y, w, h) => {
      const cx = x + w / 2, ky = y + 70, wy = y + h - 120;
      g.font = `600 17px ${SANS}`; g.fillStyle = INK.muted; g.textAlign = "center"; g.fillText("2 OF 3 CO-SIGNERS", cx, y + 36);
      [-1, 0, 1].forEach((s, i) => {
        const kx = cx + s * w * 0.3, on = i < 2;
        g.strokeStyle = on ? INK.green : INK.faint; g.lineWidth = 3; g.beginPath(); g.moveTo(kx, ky + 64); g.lineTo(kx, (ky + wy) / 2 + 20); g.lineTo(cx, (ky + wy) / 2 + 20); g.lineTo(cx, wy); g.stroke();
        g.fillStyle = INK.surface; g.fillRect(kx - 46, ky, 92, 64); g.fillStyle = on ? INK.green : INK.border; g.fillRect(kx - 46, ky, 92, 6);
        g.fillStyle = INK.fg; g.font = `600 19px ${MONO}`; g.fillText(`key ${i + 1}`, kx, ky + 32); g.fillStyle = on ? INK.green : INK.faint; g.font = `16px ${SANS}`; g.fillText(on ? "signed" : "not needed", kx, ky + 54);
      });
      g.fillStyle = INK.surface; g.fillRect(cx - 150, wy, 300, 74); g.fillStyle = INK.orange; g.fillRect(cx - 150, wy, 300, 6);
      g.fillStyle = INK.fg; g.font = `600 20px ${MONO}`; g.fillText("wsh(sortedmulti(2, …))", cx, wy + 36); g.fillStyle = INK.muted; g.font = `16px ${SANS}`; g.fillText("the descriptor: keep it with every seed", cx, wy + 60);
    },
    // Inputs on the left, outputs on the right, the fee what is left.
    flow: (g, x, y, w, h) => {
      const lx = x + 28, rx = x + w - 28, bw = w * 0.34, mid = y + h / 2;
      const card = (bx, by, label, value, tone) => { g.fillStyle = INK.surface; g.fillRect(bx, by, bw, 56); g.fillStyle = tone; g.fillRect(bx, by, 5, 56); g.fillStyle = INK.muted; g.font = `16px ${SANS}`; g.textAlign = "left"; g.fillText(label, bx + 16, by + 22); g.fillStyle = INK.fg; g.font = `600 19px ${MONO}`; g.fillText(value, bx + 16, by + 45); };
      const ins = [["input 0", "0.5000"], ["input 1", "0.2500"]], outs = [["payment", "0.6000", INK.accent], ["change · yours", "0.1495", INK.green]];
      g.font = `600 17px ${SANS}`; g.fillStyle = INK.muted; g.textAlign = "left"; g.fillText("INPUTS", lx, y + 36); g.textAlign = "right"; g.fillText("OUTPUTS", rx, y + 36);
      ins.forEach(([label, value], i) => { const by = mid - 100 + i * 76; card(lx, by, label, value, INK.faint); g.strokeStyle = INK.faint; g.lineWidth = 2; g.beginPath(); g.moveTo(lx + bw, by + 28); g.bezierCurveTo(x + w / 2, by + 28, x + w / 2, mid - 20, rx - bw, mid - 20); g.stroke(); });
      outs.forEach(([label, value, tone], i) => { const by = mid - 100 + i * 76; card(rx - bw, by, label, value, tone); });
      g.fillStyle = INK.surface; g.fillRect(x + w / 2 - 90, mid + 78, 180, 50); g.fillStyle = INK.warn; g.fillRect(x + w / 2 - 90, mid + 78, 180, 5);
      g.fillStyle = INK.fg; g.font = `600 19px ${MONO}`; g.textAlign = "center"; g.fillText("fee 0.0005", x + w / 2, mid + 112);
    },
    // The work for each extra character.
    grind: (g, x, y, w, h) => {
      const rows = [[1, "32"], [2, "1,024"], [3, "32,768"], [4, "1,048,576"], [5, "33,554,432"]], x0 = x + 28, room = w - 56, step = (h - 70) / rows.length;
      g.font = `600 17px ${SANS}`; g.fillStyle = INK.muted; g.textAlign = "left"; g.fillText("TRIES FOR A BECH32 PREFIX, ON AVERAGE", x0, y + 36);
      rows.forEach(([chars, tries], i) => {
        const top = y + 56 + i * step;
        g.fillStyle = INK.border; g.fillRect(x0, top + 26, room, 12);
        g.fillStyle = INK.orange; g.fillRect(x0, top + 26, room * (i + 1) / rows.length, 12);
        g.fillStyle = INK.fg; g.font = `600 20px ${MONO}`; g.textAlign = "left"; g.fillText(`${chars} character${chars > 1 ? "s" : ""}`, x0, top + 18);
        g.fillStyle = INK.muted; g.textAlign = "right"; g.fillText(tries, x0 + room, top + 18);
      });
    }
  };
  const paint = (g, lesson, index) => {
    const page = lesson.pages[index], pad = 64;
    g.fillStyle = INK.bg; g.fillRect(0, 0, W, H);
    g.fillStyle = INK.surface; g.strokeStyle = INK.border; g.lineWidth = 2;
    g.beginPath(); g.roundRect(24, 24, W - 48, H - 48, 20); g.fill(); g.stroke();
    // The head: the station's number and name, and the app's own words for the tool.
    g.textBaseline = "alphabetic"; g.textAlign = "left";
    g.fillStyle = INK.orange; g.font = `700 60px ${MONO}`; g.fillText(lesson.number, pad, 112);
    g.fillStyle = INK.fg; g.font = `44px ${SERIF}`; g.fillText(lesson.name, pad + 96, 108);
    g.textAlign = "right"; g.fillStyle = INK.accent; g.font = `700 16px ${SANS}`; g.fillText("E N T R O P Y L A B", W - pad, 80);
    g.fillStyle = INK.muted; g.font = `19px ${SANS}`; g.fillText(lesson.app, W - pad, 110);
    // The pages as the app's folder tabs.
    let tx = pad;
    g.textAlign = "left";
    TABS.forEach((tab, i) => {
      g.font = `600 19px ${SANS}`;
      const tw = g.measureText(tab).width + 36, on = i === index;
      g.fillStyle = on ? INK.raised : INK.surface; g.beginPath(); g.roundRect(tx, 140, tw, 42, [10, 10, 0, 0]); g.fill();
      if (on) { g.fillStyle = INK.orange; g.fillRect(tx, 140, tw, 4); }
      g.fillStyle = on ? INK.fg : INK.faint; g.fillText(tab, tx + 18, 168);
      tx += tw + 8;
    });
    g.fillStyle = INK.border; g.fillRect(pad, 182, W - pad * 2, 2);
    // The body: a heading, then paragraphs or numbered steps.
    const side = page.rows || page.draw, room = side ? 610 : W - pad * 2;
    let y = 246;
    g.fillStyle = INK.fg; g.font = `34px ${SERIF}`;
    for (const row of wrap(g, page.head, room)) { g.fillText(row, pad, y); y += 42; }
    y += 14;
    g.font = `23px ${SANS}`;
    if (page.steps) page.steps.forEach((step, i) => {
      g.fillStyle = INK.orange; g.font = `700 22px ${MONO}`; g.fillText(`${i + 1}`, pad, y);
      g.fillStyle = INK.fg; g.font = `23px ${SANS}`;
      for (const row of wrap(g, step, room - 44)) { g.fillText(row, pad + 44, y); y += 32; }
      y += 8;
    });
    else for (const text of page.say) {
      g.fillStyle = INK.fg;
      for (const row of wrap(g, text, room)) { g.fillText(row, pad, y); y += 33; }
      y += 16;
    }
    // The side card: values in the app's readout style, square and edgeless, or a drawing.
    if (side) {
      const sx = 724, sy = 212, sw = W - pad - sx, sh = 408;
      g.fillStyle = INK.raised; g.fillRect(sx, sy, sw, sh);
      if (page.draw) DRAW[page.draw](g, sx, sy, sw, sh);
      else {
        const step = Math.min(78, (sh - 30) / page.rows.length);
        page.rows.forEach(([label, value], i) => {
          const top = sy + 26 + i * step;
          g.textAlign = "left"; g.fillStyle = INK.muted; g.font = `600 16px ${SANS}`; g.fillText(label.toUpperCase(), sx + 28, top + 14);
          g.fillStyle = INK.fg; g.font = `600 22px ${MONO}`;
          let value_ = value;
          while (g.measureText(value_).width > sw - 56 && g.font.includes("22px")) g.font = `600 19px ${MONO}`;
          if (g.measureText(value_).width > sw - 56) g.font = `600 16px ${MONO}`;
          g.fillText(value_, sx + 28, top + 44);
        });
      }
    }
    // The note at the foot: the app's one note pattern, a square block with a coloured left edge.
    const [tone, words] = page.note, [color, label] = TONE[tone], ny = 646, nh = 106;
    g.fillStyle = INK.raised; g.fillRect(pad, ny, W - pad * 2, nh); g.fillStyle = color; g.fillRect(pad, ny, 7, nh);
    g.textAlign = "left"; g.fillStyle = color; g.font = `700 15px ${SANS}`; g.fillText(label.toUpperCase(), pad + 28, ny + 32);
    // The note's words in two rows, set smaller where they would not fit, so none of them is dropped.
    g.fillStyle = INK.fg;
    let size = 23, rows = [];
    for (; size >= 15; size--) { g.font = `${size}px ${SANS}`; rows = wrap(g, words, W - pad * 2 - 56); if (rows.length <= 2) break; }
    rows.forEach((row, i) => g.fillText(row, pad + 28, ny + 64 + i * (rows.length > 2 ? 21 : 30) - (rows.length > 2 ? 8 : 0)));
  };

  // One canvas for every lesson, painted for the page shown; made the first time a board opens.
  let canvas = null;
  const boards = new Map();
  const board = (id) => {
    let made = boards.get(id);
    if (made) return made;
    const lesson = LESSONS[id];
    if (!lesson) throw new Error(`No lesson for ${id}`);
    const show = () => {
      if (!canvas) { canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H; }
      paint(canvas.getContext("2d"), lesson, made.index);
      made.version++;
    };
    made = {
      title: `${lesson.number} ${lesson.name}`, help: "Arrow keys turn the pages.", count: lesson.pages.length, index: 0, version: 0, expanded: true, plain: true, links: SITE,
      get canvas() { if (!canvas) show(); return canvas; },
      get caption() { return `${TABS[made.index]} · page ${made.index + 1} of ${lesson.pages.length}`; },
      get note() { return lesson.pages[made.index].note[1]; },
      go(i) { made.index = (i + lesson.pages.length) % lesson.pages.length; show(); },
      // Opened afresh it starts from its first page, repainted, since another lesson may have had the canvas.
      open() { made.index = 0; show(); return made; }
    };
    boards.set(id, made);
    return made;
  };
  BL.cleanroomLessons = { LESSONS, TABS, board, paint, SIZE: [W, H] };
})();
