// The rules of ui/src/lib/openclaw-id/sign-in-callback.css. See unsupported-browser-styles.ts.
const style = document.createElement("style");
style.textContent = `
body.openclaw-id-callback {
  display: grid;
  place-items: center;
  min-height: 100dvh;
  margin: 0;
  padding: 0;
  background: var(--bg);
  color: var(--text);
  text-align: center;
  color-scheme: light dark;
}
.openclaw-id-callback > main {
  margin-block-end: 12dvh;
  font-size: 15px;
  line-height: 1.5;
}
`;
document.head.append(style);

export {};
