import { DatabaseSync } from "node:sqlite";
import { createHash, timingSafeEqual } from "node:crypto";
import { validId } from "../shared/protocol.js";

export function openStore(path = ":memory:") {
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, verifier BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS messages (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT UNIQUE NOT NULL, room TEXT NOT NULL, sender TEXT NOT NULL,
      peerId TEXT NOT NULL, text TEXT NOT NULL, image TEXT NOT NULL,
      createdAt TEXT NOT NULL, unread INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS history ON messages(room, seq);
    CREATE INDEX IF NOT EXISTS sent ON messages(sender, seq);
    CREATE INDEX IF NOT EXISTS received ON messages(peerId, seq);
  `);
  const register = db.prepare("INSERT OR IGNORE INTO users VALUES (?, ?)");
  const find = db.prepare("SELECT verifier FROM users WHERE id = ?");
  const list = db.prepare(`
    WITH mine AS (
      SELECT seq, CASE WHEN sender = ?1 THEN peerId ELSE sender END other,
        CASE WHEN peerId = ?1 THEN unread ELSE 0 END pending
      FROM messages WHERE sender = ?1 OR peerId = ?1
    ), latest AS (
      SELECT other, max(seq) last, sum(pending) unread FROM mine GROUP BY other
    )
    SELECT other AS peerId, latest.unread, sender, createdAt,
      CASE WHEN image != '' THEN 'Photo' ELSE substr(text,1,96) END preview
    FROM latest JOIN messages ON seq = last ORDER BY seq DESC
  `);
  const history = db.prepare(
    "SELECT id,sender,peerId,text,image,createdAt FROM messages WHERE room=? ORDER BY seq"
  );
  const add = db.prepare(
    "INSERT INTO messages (id,room,sender,peerId,text,image,createdAt) VALUES (?,?,?,?,?,?,?)"
  );
  // Bound reconnect payloads even when a thread contains many photos.
  const trim = db.prepare(`
    DELETE FROM messages WHERE seq IN (
      SELECT seq FROM (
        SELECT seq, row_number() OVER w AS pos, sum(length(image)) OVER w AS bytes
        FROM messages WHERE room=? WINDOW w AS (ORDER BY seq DESC)
      ) WHERE pos > 100 OR bytes > 6000000
    )
  `);
  const read = db.prepare(
    `UPDATE messages SET unread=0 WHERE peerId=? AND sender=? AND unread=1
      AND (? IS NULL OR seq <= (SELECT seq FROM messages WHERE room=? AND id=?))`
  );
  return {
    authenticate(id, key) {
      if (
        !validId(id) ||
        typeof key !== "string" ||
        !/^[\w-]{32,64}$/.test(key)
      )
        return false;
      const verifier = createHash("sha256").update(key).digest();
      register.run(id, verifier);
      return timingSafeEqual(find.get(id).verifier, verifier);
    },
    exists: (id) => Boolean(find.get(id)),
    inbox: (id) => list.all({ 1: id }),
    history: (room) => history.all(room),
    save(room, message) {
      const { id, sender, peerId, text, image, createdAt } = message;
      add.run(id, room, sender, peerId, text, image, createdAt);
      trim.run(room);
    },
    markRead: (id, peer, room, through = null) =>
      read.run(id, peer, through, room, through).changes,
    close: () => db.close(),
  };
}
