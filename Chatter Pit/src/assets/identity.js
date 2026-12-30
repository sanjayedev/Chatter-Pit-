import { nanoid } from "nanoid";
import { validId } from "../../shared/protocol.js";
import { isNative } from "../native.js";

export function serverOrigin(value) {
  try {
    const url = new URL(value);
    const secure = url.protocol === "https:";
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      !secure &&
      !(url.protocol === "http:" && (local || location.protocol === "http:"))
    )
      return "";
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/"
    )
      return "";
    return url.origin;
  } catch {
    return "";
  }
}

export function defaultServer() {
  if (import.meta.env.VITE_SOCKET_URL)
    return serverOrigin(import.meta.env.VITE_SOCKET_URL);
  if (isNative || location.hostname.endsWith(".github.io")) return "";
  if (import.meta.env.DEV || location.port === "4173")
    return location.protocol + "//" + location.hostname + ":3001";
  return location.origin;
}

export function loadIdentity() {
  const override = localStorage.getItem("chatterpit_server");
  const server = override ? serverOrigin(override) : defaultServer();
  let userId = localStorage.getItem("chatterpit_id");
  if (!validId(userId)) {
    userId = "cp_" + nanoid(10);
    localStorage.setItem("chatterpit_id", userId);
  }
  // Never send one server's key to a different server. The original six
  // character pass key was display-only and was never registered.
  const slot = "chatterpit_key:" + server + ":" + userId;
  let key = localStorage.getItem(slot);
  if (server && !key) {
    key = nanoid(32);
    localStorage.setItem(slot, key);
  }
  return { server, userId, key };
}

export function inviteLink({ server, userId }) {
  if (!server) return "";
  const publicApp = import.meta.env.VITE_PUBLIC_APP_URL;
  const base =
    server !== defaultServer()
      ? server
      : publicApp ||
        (isNative ? server : location.origin + import.meta.env.BASE_URL);
  return base.replace(/\/+$/, "") + "/u/" + userId;
}
