import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import FirstPage from "./assets/Fp.jsx";
import ChatPage from "./assets/chat.jsx";

const basename = import.meta.env.BASE_URL.replace(/\/+$/, "") || "/";

export default function App() {
  return (
    <BrowserRouter basename={basename}>
      <Routes>
        <Route path="/" element={<FirstPage />} />
        <Route path="/Account" element={<ChatPage account />} />
        <Route path="/ChatPage" element={<ChatPage />} />
        <Route path="/u/:peerId" element={<ChatPage />} />
        <Route path="*" element={<Navigate to="/ChatPage" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
