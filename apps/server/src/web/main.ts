import "./style.css";
import { roomIdSchema } from "@gayagaya/shared";
import * as v from "valibot";
import { renderLanding } from "./landing";
import { renderMessage } from "./message";
import { runRoomFlow } from "./roomFlow";
import { clearSignInErrorFromUrl, signInErrorFromSearch } from "./signInError";
import { locale, t } from "./texts";

document.documentElement.lang = locale;
// iOS の Safari は、タッチの処理が 1 つも無いページでは、押している間の :active を出さない。
// ボタンを押した感じ (沈む・縮む) を出すためだけの、何もしない処理。
document.addEventListener("touchstart", () => {}, { passive: true });

const ROOM_PATH = /^\/r\/([^/]+)\/?$/;

const main = async (root: HTMLElement): Promise<void> => {
  const match = ROOM_PATH.exec(window.location.pathname);
  if (!match) {
    const error = signInErrorFromSearch(window.location.search);
    clearSignInErrorFromUrl();
    return renderLanding(root, error);
  }
  const roomId = match[1] ?? "";
  if (!v.is(roomIdSchema, roomId)) return renderMessage(root, t.roomNotFound);
  await runRoomFlow(root, roomId);
};

const root = document.getElementById("app");
if (!root) throw new Error("app root element not found");
void main(root);
