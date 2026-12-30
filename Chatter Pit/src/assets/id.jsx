import { useState } from "react";
import { ArrowLeft, Copy, Share2, Settings2 } from "lucide-react";
import QRCode from "react-qr-code";
import { defaultServer, inviteLink, serverOrigin } from "./identity.js";

export default function Account({
  identity,
  back,
  connected,
  problem,
  notify,
}) {
  const [url, setUrl] = useState(
    localStorage.getItem("chatterpit_server") || ""
  );
  const [error, setError] = useState("");
  const link = inviteLink(identity);

  function save(event) {
    event.preventDefault();
    const value = url.trim();
    const server = serverOrigin(value);
    if (value && !server)
      return setError(
        "Enter an HTTPS address without a path, query or credentials."
      );
    if (!value && !defaultServer())
      return setError("This app needs a realtime server URL.");
    if (value) localStorage.setItem("chatterpit_server", server);
    else localStorage.removeItem("chatterpit_server");
    location.reload();
  }

  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      notify("Copied to clipboard");
    } catch {
      notify("Select the text and copy it manually.");
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "Chat on Chatter Pit", url: link });
    } catch (err) {
      if (err.name !== "AbortError") copy(link);
    }
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-md px-5 py-6">
      <header className="mb-6 flex items-center gap-3">
        <button onClick={back} className="icon" aria-label="Back to chats">
          <ArrowLeft />
        </button>
        <h1 className="text-xl font-semibold">Your Chatter Pit ID</h1>
      </header>
      {problem && (
        <p role="alert" className="mb-4 text-sm text-amber-200">
          {problem}
        </p>
      )}
      <section className="card text-center">
        {link && (
          <div className="mx-auto mb-5 w-fit rounded-2xl bg-white p-4">
            <QRCode value={link} size={176} />
          </div>
        )}
        <div className="flex items-center justify-center gap-2">
          <strong className="select-all font-mono text-lg">
            {identity.userId}
          </strong>
          <button
            className="icon"
            aria-label="Copy ID"
            onClick={() => copy(identity.userId)}
          >
            <Copy size={17} />
          </button>
        </div>
        <p className="mt-2 text-sm text-neutral-400">
          {connected
            ? "Share your ID or let a friend scan this code with their phone camera."
            : "Connect to your server before sharing your ID."}
        </p>
        {link && (
          <>
            <p className="my-4 select-all break-all text-xs text-blue-300">
              {link}
            </p>
            <div className="flex gap-2">
              <button className="primary flex-1" onClick={() => copy(link)}>
                <Copy size={17} /> Copy link
              </button>
              {navigator.share && (
                <button className="secondary" onClick={share}>
                  <Share2 size={17} /> Share
                </button>
              )}
            </div>
          </>
        )}
      </section>
      <details open={!connected} className="card mt-4">
        <summary className="cursor-pointer font-medium">
          <Settings2 className="mr-2 inline" size={18} />
          Realtime server
        </summary>
        <form onSubmit={save} className="mt-4 space-y-3 text-sm">
          <label htmlFor="server">Realtime server URL</label>
          <input
            id="server"
            className="field mt-2"
            type="url"
            placeholder={defaultServer() || "https://your-server.example.com"}
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError("");
            }}
          />
          <p className="text-neutral-400">
            Use the same trusted server as your friend. Each server has its own
            history and can read messages.{" "}
            {defaultServer() && "Leave blank to use the default."}
          </p>
          {error && (
            <p role="alert" className="text-red-300">
              {error}
            </p>
          )}
          <button className="secondary w-full">Save and reconnect</button>
        </form>
      </details>
      <p className="mt-5 px-2 text-sm leading-relaxed text-neutral-400">
        Your access key stays in this browser and is used to sign in to the
        server. Clearing site data removes your access. Messages aren't
        end-to-end encrypted.
      </p>
    </main>
  );
}
