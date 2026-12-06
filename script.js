/* Secret Between Us
 * Browser port of the original Python ADFGX decryptor. The algorithm, constants
 * and conventions are kept identical to the Python source so ciphertext from the
 * original encryptor decodes exactly. */

"use strict";

const ALPHABET = "ABCDEFGHIKLMNOPQRSTUVWXYZ";
const SYMBOLS = "ADFGX";
const HEX_MAP = "ABCDEFGHIKLMNOPQ";

class DecodeError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "DecodeError";
    this.code = code;
  }
}

/* Python: for c in key.upper().replace("J","I") + ALPHABET: keep unseen letters of ALPHABET */
function createSquare(key) {
  let chars = "";
  for (const c of key.toUpperCase().replace(/J/g, "I") + ALPHABET) {
    if (ALPHABET.includes(c) && !chars.includes(c)) chars += c;
  }
  const square = [];
  for (let i = 0; i < 25; i += 5) square.push(chars.slice(i, i + 5));
  return square;
}

/* Mirrors Python decrypt(); throws DecodeError instead of ValueError/IndexError/KeyError. */
function decrypt(ciphertext, key) {
  // Python: "".join(ciphertext.upper().split())
  ciphertext = ciphertext.toUpperCase().split(/\s+/).join("");

  // Python len(key) and key[i] work on code points, so do the same here.
  const keyChars = Array.from(key);
  const n = keyChars.length;

  if (n === 0) {
    throw new DecodeError("empty-password", "Enter the secret password.");
  }
  if (!ciphertext) {
    throw new DecodeError("empty-message", "Paste the encrypted message first.");
  }
  if (ciphertext.length % 2) {
    throw new DecodeError(
      "length",
      "This encrypted message looks incomplete. It should contain an even number of letters, so part of it may be missing."
    );
  }
  for (const c of ciphertext) {
    if (!SYMBOLS.includes(c)) {
      throw new DecodeError(
        "characters",
        "An encrypted message can only contain the letters A, D, F, G and X. Check that nothing extra was copied along with it."
      );
    }
  }

  const failure = () =>
    new DecodeError(
      "decode",
      "This message could not be unlocked. The password may be incorrect, or the encrypted text may be damaged or incomplete."
    );

  // Reverse columnar transposition
  const rows = Math.floor((ciphertext.length + n - 1) / n);
  const fullColumns = ciphertext.length % n || n;

  // sorted(range(n), key=lambda i: (key[i], i))
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const ca = keyChars[a].codePointAt(0);
    const cb = keyChars[b].codePointAt(0);
    return ca - cb || a - b;
  });

  const columns = new Array(n).fill("");
  let position = 0;
  for (const col of order) {
    const length = col < fullColumns ? rows : rows - 1;
    columns[col] = ciphertext.slice(position, position + length);
    position += length;
  }

  let fractionated = "";
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < n; c++) {
      if (r < columns[c].length) fractionated += columns[c][r];
    }
  }

  // Reverse ADFGX fractionation
  const square = createSquare(key);
  let encoded = "";
  for (let i = 0; i < fractionated.length; i += 2) {
    const r = SYMBOLS.indexOf(fractionated[i]);
    const c = SYMBOLS.indexOf(fractionated[i + 1]);
    if (r < 0 || c < 0 || i + 1 >= fractionated.length) throw failure();
    encoded += square[r][c];
  }

  // Recover hexadecimal text (a square letter outside HEX_MAP means a wrong key or damaged data)
  let hexText = "";
  for (const ch of encoded) {
    const idx = HEX_MAP.indexOf(ch);
    if (idx < 0) throw failure();
    hexText += idx.toString(16).toUpperCase();
  }
  if (hexText.length % 2) throw failure();

  // Recover exact original message (strict UTF-8; keep a leading BOM if present)
  const bytes = new Uint8Array(hexText.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hexText.substr(i * 2, 2), 16);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (e) {
    throw failure();
  }
}

/* ---------- Interface ---------- */
if (typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);

  const form = $("decoder-form");
  const cipherEl = $("cipher");
  const passwordEl = $("password");
  const toggleBtn = $("toggle-password");
  const errorEl = $("error");
  const decoderPanel = $("decoder-panel");
  const resultPanel = $("result-panel");
  const resultTitle = $("result-title");
  const messageEl = $("message");
  const copyBtn = $("copy-btn");
  const copyStatus = $("copy-status");
  const seal = $("seal");

  let copyTimer = null;

  function showError(text, focusEl) {
    errorEl.textContent = text;
    errorEl.hidden = false;
    if (focusEl) focusEl.focus();
  }

  function hideError() {
    errorEl.hidden = true;
    errorEl.textContent = "";
  }

  function showForm() {
    resultPanel.hidden = true;
    decoderPanel.hidden = false;
    document.body.classList.remove("unlocked");
    seal.classList.remove("open");
    messageEl.textContent = "";
    copyStatus.textContent = "";
    clearTimeout(copyTimer);
  }

  function showResult(text) {
    messageEl.textContent = text;
    decoderPanel.hidden = true;
    resultPanel.hidden = false;
    messageEl.classList.remove("reveal");
    void messageEl.offsetWidth; // restart the reveal animation
    messageEl.classList.add("reveal");
    document.body.classList.add("unlocked");
    seal.classList.add("open");
    resultTitle.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    hideError();

    const cipher = cipherEl.value;
    const password = passwordEl.value;

    if (!cipher.trim()) return showError("Paste the encrypted message first.", cipherEl);
    if (!password) return showError("Enter the secret password.", passwordEl);

    try {
      // Same as the Python script: password is upper-cased, otherwise used exactly as typed.
      showResult(decrypt(cipher, password.toUpperCase()));
    } catch (err) {
      if (err instanceof DecodeError) {
        const target = err.code === "decode" ? passwordEl : cipherEl;
        showError(err.message, target);
      } else {
        showError("Something unexpected went wrong. Check the encrypted message and password, then try again.");
      }
    }
  });

  [cipherEl, passwordEl].forEach((el) => el.addEventListener("input", hideError));

  toggleBtn.addEventListener("click", () => {
    const showing = passwordEl.type === "text";
    passwordEl.type = showing ? "password" : "text";
    toggleBtn.textContent = showing ? "Show" : "Hide";
    toggleBtn.setAttribute("aria-pressed", String(!showing));
  });

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    if (!ok) throw new Error("copy failed");
  }

  copyBtn.addEventListener("click", async () => {
    clearTimeout(copyTimer);
    try {
      await copyText(messageEl.textContent);
      copyStatus.textContent = "Message copied.";
      copyStatus.classList.remove("bad");
    } catch (e) {
      copyStatus.textContent = "Couldn't copy automatically. Select the text and copy it manually.";
      copyStatus.classList.add("bad");
    }
    copyTimer = setTimeout(() => (copyStatus.textContent = ""), 3000);
  });

  $("another-btn").addEventListener("click", () => {
    cipherEl.value = "";
    hideError();
    showForm();
    cipherEl.focus();
  });

  $("clear-btn").addEventListener("click", () => {
    cipherEl.value = "";
    passwordEl.value = "";
    passwordEl.type = "password";
    toggleBtn.textContent = "Show";
    toggleBtn.setAttribute("aria-pressed", "false");
    hideError();
    showForm();
    cipherEl.focus();
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { decrypt, createSquare, DecodeError };
}
