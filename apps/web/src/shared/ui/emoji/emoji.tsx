/** Fluent Emoji by Microsoft, MIT licence, and food drawn for Авоська in the same style. */
const files = import.meta.glob<string>("./icons/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
const urls = new Map(
  Object.entries(files).map(([path, url]) => [path.slice("./icons/".length, -".webp".length), url]),
);

export const emojiNames: readonly string[] = [...urls.keys()];

export function Emoji({ name, lazy = false }: { name: string; lazy?: boolean }) {
  return (
    <img
      className="emoji"
      src={urls.get(name)}
      alt=""
      draggable={false}
      loading={lazy ? "lazy" : "eager"}
      decoding={lazy ? "async" : "sync"}
    />
  );
}

export function emojiUrl(name: string): string | undefined {
  return urls.get(name);
}
