// First, so that the styles of components win over the common ones.
import "./styles/global.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { FamilyClient } from "@/entities/family";
import { readyFirstPictures } from "@/pages/home";
import { App } from "./app";
import { keepUpdated } from "./updates";

/** The start screen of the phone stays until the font is here, but not longer than this. */
const PATIENCE = 400;

async function start() {
  const root = document.getElementById("root");
  if (!root) throw new Error("index.html has no #root element");
  const client = new FamilyClient();
  // A font that did not load is no reason to show nothing: the text then uses the system one.
  const fonts = document.fonts.load("16px Onest", "Жq").catch(() => []);
  await client.start();
  // The pictures of the first screen load while the screen is built and mostly come in time for
  // its first frame. Waiting for them made a slow phone show the cart later more often than it
  // saved a picture that comes a moment after the text.
  const { list } = client.state;
  if (list) void readyFirstPictures(list, client.photos.revision);
  // Text in a font that comes later would jump.
  await Promise.race([fonts, new Promise((resolve) => setTimeout(resolve, PATIENCE))]);
  createRoot(root).render(
    <StrictMode>
      <App client={client} />
    </StrictMode>,
  );
}

void start();
void keepUpdated();
