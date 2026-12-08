import * as anchor from "@anchor-lang/core";
import { Program } from "@anchor-lang/core";
const { Keypair, PublicKey } = anchor.web3;
type PublicKey = anchor.web3.PublicKey;
import { assert } from "chai";
import { Moonmatch } from "../target/types/moonmatch";

describe("moonmatch", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.moonmatch as Program<Moonmatch>;
  const user = provider.wallet.publicKey;

  const [profile] = PublicKey.findProgramAddressSync(
    [Buffer.from("profile"), user.toBuffer()],
    program.programId
  );
  const likePda = (mint: PublicKey) =>
    PublicKey.findProgramAddressSync(
      [Buffer.from("like"), user.toBuffer(), mint.toBuffer()],
      program.programId
    )[0];

  const mintA = Keypair.generate().publicKey;
  const mintB = Keypair.generate().publicKey;
  const mintC = Keypair.generate().publicKey;

  const doLike = (mint: PublicKey, kind: number) =>
    program.methods
      .like(kind)
      .accountsPartial({ user, mint, profile, like: likePda(mint) })
      .rpc();
  const doUpgrade = (mint: PublicKey) =>
    program.methods
      .upgradeToSuper()
      .accountsPartial({ user, mint, profile, like: likePda(mint) })
      .rpc();

  async function expectFail(p: Promise<unknown>, needle: string) {
    try {
      await p;
    } catch (e: any) {
      const msg = `${e?.message ?? ""} ${JSON.stringify(e?.logs ?? e?.transactionLogs ?? "")} ${e}`;
      assert.include(msg, needle);
      return;
    }
    assert.fail(`expected failure containing "${needle}"`);
  }

  it("init_profile creates Profile with likes == 0", async () => {
    await program.methods.initProfile().accountsPartial({ user, profile }).rpc();
    const p = await program.account.profile.fetch(profile);
    assert.equal(p.likes, 0);
    assert.equal(p.supers, 0);
    assert.equal(p.user.toBase58(), user.toBase58());
  });

  it("like(0) creates Like and profile.likes == 1", async () => {
    await doLike(mintA, 0);
    const l = await program.account.like.fetch(likePda(mintA));
    assert.equal(l.kind, 0);
    assert.equal(l.mint.toBase58(), mintA.toBase58());
    assert.equal(l.user.toBase58(), user.toBase58());
    assert.equal((await program.account.profile.fetch(profile)).likes, 1);
  });

  it("like(1) on a second mint increments supers", async () => {
    await doLike(mintB, 1);
    const l = await program.account.like.fetch(likePda(mintB));
    assert.equal(l.kind, 1);
    const p = await program.account.profile.fetch(profile);
    assert.equal(p.supers, 1);
    assert.equal(p.likes, 2);
  });

  it("like(0) again on the same mint throws", async () => {
    await expectFail(doLike(mintA, 0), "already in use");
  });

  it("like(2) throws InvalidKind", async () => {
    await expectFail(doLike(mintC, 2), "InvalidKind");
  });

  it("upgrade_to_super on a kind-0 like sets kind 1 and supers +1", async () => {
    const before = await program.account.profile.fetch(profile);
    await doUpgrade(mintA);
    assert.equal((await program.account.like.fetch(likePda(mintA))).kind, 1);
    const after = await program.account.profile.fetch(profile);
    assert.equal(after.supers, before.supers + 1);
  });

  it("second upgrade_to_super throws AlreadySuper", async () => {
    await expectFail(doUpgrade(mintA), "AlreadySuper");
  });

  it("emits Liked event with the correct mint", async () => {
    const mintD = Keypair.generate().publicKey;
    let resolve!: (v: any) => void;
    const got = new Promise<any>((r) => (resolve = r));
    const id = program.addEventListener("liked", (ev: any) => {
      if (ev.mint.toBase58() === mintD.toBase58()) resolve(ev);
    });
    await doLike(mintD, 0);
    const ev = await Promise.race([
      got,
      new Promise<any>((_, rej) => setTimeout(() => rej(new Error("no event")), 15000)),
    ]);
    await program.removeEventListener(id);
    assert.equal(ev.mint.toBase58(), mintD.toBase58());
    assert.equal(ev.user.toBase58(), user.toBase58());
    assert.equal(ev.kind, 0);
  });
});
