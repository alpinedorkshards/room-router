import { createRoom } from "bonktools";

const e = process.env;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const endpoint = e.WORKER_URL.replace(/\/$/, "");

const report = async (status, extra = {}) => {
    const r = await fetch(`${endpoint}/result`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-Worker-Secret": e.WORKER_SECRET
        },
        body: JSON.stringify({
            id: e.REQUEST_ID,
            status,
            ...extra
        })
    });

    if (!r.ok) throw new Error(`Report failed: ${r.status}`);
};

let room;

try {
    room = await createRoom({
        auth: {
            type: "guest",
            guestName: "Room Creator"
        },
        desiredState: {
            roomName: e.ROOM_NAME,
            password: e.ROOM_PASSWORD,
            maxPlayers: Number(e.MAX_PLAYERS),
            mode: "b",
            rounds: 3
        },
        hidden: e.HIDDEN === "true",
        minLevel: Number(e.MIN_LEVEL),
        maxLevel: Number(e.MAX_LEVEL),
        timeoutMs: 20000
    });

    const waiting = new Promise(resolve => {
        let finished = false;

        const finish = async (status, extra = {}) => {
            if (finished) return;
            finished = true;
            clearTimeout(timer);

            await report(status, {
                url: room.shareLink,
                ...extra
            }).catch(() => {});

            room.disconnect();
            resolve();
        };

        const timer = setTimeout(() => {
            finish("timeout");
        }, 150000);

        room.on("player-join", async player => {
            if (finished) return;

            try {
                room.giveHost(player.id);

                const deadline = Date.now() + 5000;

                while (
                    Date.now() < deadline &&
                    room.state.hostId !== player.id
                ) {
                    await sleep(150);
                }

                if (room.state.hostId === player.id) {
                    await finish("host-transferred", {
                        player: player.userName
                    });
                } else {
                    await finish("transfer-failed", {
                        error: "Host transfer could not be confirmed"
                    });
                }
            } catch (error) {
                await finish("transfer-failed", {
                    error: String(error).slice(0, 250)
                });
            }
        });
    });

    await report("ready", {
        url: room.shareLink
    });

    await waiting;

} catch (error) {
    if (room) room.disconnect();

    await report("failed", {
        error: String(error).slice(0, 300)
    }).catch(() => {});

    process.exitCode = 1;
}
