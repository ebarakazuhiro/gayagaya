import { env, evictDurableObject } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectHostWs, connectParticipantWs, createRoom, joinRoom, settle } from "./test-helpers";

afterEach(() => settle(50));

describe("ホストへ知らせる、つながっている参加者の数", () => {
  it("ホストがつながったとき、snapshot のあとに今の人数 (0 も) が届く", async () => {
    const room = await createRoom();
    const first = await connectHostWs(room);
    await first.waitForCount(1);
    await vi.waitFor(() => expect(first.participantCounts).toEqual([0]));
    first.ws.close();

    const a = await connectParticipantWs(await joinRoom(room.roomId));
    const b = await connectParticipantWs(await joinRoom(room.roomId));
    const second = await connectHostWs(room);
    await vi.waitFor(() => expect(second.participantCounts).toEqual([2]));
    a.ws.close();
    b.ws.close();
    second.ws.close();
  });

  it("参加者がつながるたび、抜けるたびに届く", async () => {
    const room = await createRoom();
    const host = await connectHostWs(room);
    await vi.waitFor(() => expect(host.participantCounts).toEqual([0]));

    const a = await connectParticipantWs(await joinRoom(room.roomId));
    await vi.waitFor(() => expect(host.participantCounts).toEqual([0, 1]));
    const b = await connectParticipantWs(await joinRoom(room.roomId));
    await vi.waitFor(() => expect(host.participantCounts).toEqual([0, 1, 2]));

    a.ws.close();
    await vi.waitFor(() => expect(host.participantCounts).toEqual([0, 1, 2, 1]));
    b.ws.close();
    await vi.waitFor(() => expect(host.participantCounts).toEqual([0, 1, 2, 1, 0]));
    host.ws.close();
  });

  it("ホストの出入りでは、ほかのホストへ届かない", async () => {
    const room = await createRoom();
    const first = await connectHostWs(room);
    await vi.waitFor(() => expect(first.participantCounts).toEqual([0]));
    const second = await connectHostWs(room);
    await vi.waitFor(() => expect(second.participantCounts).toEqual([0]));
    second.ws.close();
    await settle();
    expect(first.participantCounts).toEqual([0]);
    first.ws.close();
  });

  it("同じ人が再読み込みで接続を置き換えても、人数は変わらず、通知も増えない", async () => {
    const room = await createRoom();
    const host = await connectHostWs(room);
    const session = await joinRoom(room.roomId);
    const old = await connectParticipantWs(session);
    await vi.waitFor(() => expect(host.participantCounts).toEqual([0, 1]));

    const replacement = await connectParticipantWs(session);
    await settle();
    expect(host.participantCounts).toEqual([0, 1]);
    old.ws.close();
    await settle();
    expect(host.participantCounts).toEqual([0, 1]);
    replacement.ws.close();
    await vi.waitFor(() => expect(host.participantCounts).toEqual([0, 1, 0]));
    host.ws.close();
  });

  it("休止から戻っても、接続の一覧から数え直せる", async () => {
    const room = await createRoom();
    const host = await connectHostWs(room);
    const a = await connectParticipantWs(await joinRoom(room.roomId));
    const b = await connectParticipantWs(await joinRoom(room.roomId));
    await vi.waitFor(() => expect(host.participantCounts).toEqual([0, 1, 2]));

    await evictDurableObject(env.ROOM.getByName(room.roomId));
    a.ws.close();
    await vi.waitFor(() => expect(host.participantCounts.at(-1)).toBe(1));
    b.ws.close();
    host.ws.close();
  });
});
