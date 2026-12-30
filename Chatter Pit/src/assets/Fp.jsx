import { Link, Navigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { validId } from "../../shared/protocol.js";

export default function FirstPage() {
  if (validId(localStorage.getItem("chatterpit_id")))
    return <Navigate to="/ChatPage" replace />;
  return (
    <main className="grid min-h-dvh place-items-center px-6 py-12 welcome">
      <div className="max-w-sm text-center">
        <img
          className="mx-auto mb-6 rounded-3xl shadow-xl"
          width="88"
          src={import.meta.env.BASE_URL + "app-icon.svg"}
          alt=""
        />
        <h1 className="text-4xl font-bold tracking-tight">Chatter Pit</h1>
        <p className="mt-4 text-lg leading-relaxed text-neutral-300">
          Share an ID, skip the phone number. Chat, send photos and call
          one-to-one.
        </p>
        <Link className="primary mt-9 w-full" to="/ChatPage">
          Get started <ArrowRight size={18} />
        </Link>
        <p className="mt-5 text-sm text-neutral-400">
          Your ID stays in this browser. Clearing site data will remove access.
        </p>
      </div>
    </main>
  );
}
