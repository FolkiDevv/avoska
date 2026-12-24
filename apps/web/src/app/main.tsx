// First, so that the styles of components win over the common ones.
import "./styles/global.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { FamilyClient } from "@/entities/family";
import { readyFirstPictures } from "@/pages/home";
import { App } from "./app";
import { keepUpdated } from "./updates";

/** The start screen of the phone stays until the app is ready, but not longer than this. */
const PATIENCE = 400;

async function start() {
  const root = document.getElementById("root");
  if (!root) throw new Error("index.html has no #root element");
  const client = new FamilyClient();
  // A font that did not load is no reason to show nothing: the text then uses the system one.
  const fonts = document.fonts.load("16px Onest", "Жq").catch(() => []);
  await client.start();
  // The first picture is the finished one: with its text, its font and its pictures.
  // The patience counts from here: finding the pictures takes a while on a long history.
  const patience = new Promise((resolve) => setTimeout(resolve, PATIENCE));
  const { list } = client.state;
  const pictures = list && readyFirstPictures(list, client.photos.revision);
  await Promise.race([Promise.all([fonts, pictures]), patience]);
  createRoot(root).render(
    <StrictMode>
      <App client={client} />
    </StrictMode>,
  );
}

void start();
void keepUpdated();
