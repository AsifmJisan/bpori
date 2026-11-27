/* Bpori login page
   Front-end behaviour. Real authentication is handled by Supabase through auth.js.
   index.html must load this file as: <script type="module" src="script.js"></script> */

import {
  signIn, signOut, sendPasswordReset, signInWithGoogle,
  getSession, getMyMemberships, setRemember
} from "./auth.js";

(() => {
  "use strict";

  const form = document.getElementById("loginForm");
  const email = document.getElementById("email");
  const password = document.getElementById("password");
  const toggle = document.getElementById("togglePassword");
  const remember = document.getElementById("remember");
  const forgot = document.getElementById("forgotPassword");
  const google = document.getElementById("googleLogin");
  const createAccount = document.getElementById("createAccount");
  const message = document.getElementById("message");
  const submitBtn = form.querySelector(".primary-button");

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const REMEMBER_KEY = "bpori_remembered_email";

  /* ---------- Helpers ---------- */
  function show(text, type) {
    message.textContent = text;
    message.className = "message" + (type ? " " + type : "");
  }

  function clearMessage() {
    show("", "");
  }

  function safeStorage(action, key, value) {
    try {
      if (action === "get") return localStorage.getItem(key);
      if (action === "set") localStorage.setItem(key, value);
      if (action === "remove") localStorage.removeItem(key);
    } catch (_) {
      /* storage can be blocked; the page still works without it */
    }
    return null;
  }

  function setBusy(busy) {
    submitBtn.disabled = busy;
    google.disabled = busy;
  }

  /* Friendly, non-revealing error text */
  function friendly(err) {
    const m = (err && err.message ? err.message : "").toLowerCase();
    if (m.includes("email not confirmed")) return "Please confirm your email first. Check your inbox for the confirmation link.";
    if (m.includes("rate limit") || m.includes("too many")) return "Too many attempts. Please wait a few minutes and try again.";
    if (m.includes("failed to fetch") || m.includes("network")) return "Network problem. Check your connection and try again.";
    return "Incorrect email or password.";
  }

  /* After a successful sign-in: only people with an assigned role may continue */
  async function afterSignIn() {
    const memberships = await getMyMemberships();
    if (!memberships.length) {
      await signOut();
      show("Your account has no access yet. Please contact your institution administrator.", "error");
      return;
    }
    show("Signed in successfully.", "success");
    /* NEXT STEP (Super Admin Dashboard requirement): redirect by role, e.g.
       super_admin -> /admin/, institution_admin/teacher/data_entry -> their workspace. */
  }

  /* ---------- Remember me (email only, never the password) ---------- */
  const savedEmail = safeStorage("get", REMEMBER_KEY);
  if (savedEmail) {
    email.value = savedEmail;
    remember.checked = true;
  }

  /* ---------- Show / hide password ---------- */
  toggle.addEventListener("click", () => {
    const hidden = password.type === "password";
    password.type = hidden ? "text" : "password";
    toggle.setAttribute("aria-label", hidden ? "Hide password" : "Show password");
    toggle.style.opacity = hidden ? "1" : ".8";
    password.focus();
  });

  /* ---------- Sign in ---------- */
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearMessage();

    const emailValue = email.value.trim();
    const passwordValue = password.value;

    if (!EMAIL_RE.test(emailValue)) {
      show("Enter a valid email address.", "error");
      email.focus();
      return;
    }
    if (passwordValue.length < 6) {
      show("Enter your password (at least 6 characters).", "error");
      password.focus();
      return;
    }

    if (remember.checked) safeStorage("set", REMEMBER_KEY, emailValue);
    else safeStorage("remove", REMEMBER_KEY);

    setBusy(true);
    try {
      setRemember(remember.checked);
      const { error } = await signIn(emailValue, passwordValue);
      if (error) throw error;
      await afterSignIn();
    } catch (err) {
      show(friendly(err), "error");
    } finally {
      setBusy(false);
    }
  });

  /* ---------- Forgot password ---------- */
  forgot.addEventListener("click", async (event) => {
    event.preventDefault();
    clearMessage();

    const emailValue = email.value.trim();
    if (!EMAIL_RE.test(emailValue)) {
      show("Enter your email address first, then choose Forgot password.", "error");
      email.focus();
      return;
    }

    try {
      await sendPasswordReset(emailValue);
    } catch (_) { /* never reveal whether the email exists */ }
    show("If this email is registered, a password reset link has been sent.", "success");
  });

  /* ---------- Google ---------- */
  google.addEventListener("click", async () => {
    clearMessage();
    setBusy(true);
    try {
      setRemember(remember.checked);
      const { error } = await signInWithGoogle();
      if (error) throw error;
      /* the browser now redirects to Google */
    } catch (err) {
      show("Google sign-in is not available right now.", "error");
      setBusy(false);
    }
  });

  /* ---------- Access request ---------- */
  createAccount.addEventListener("click", (event) => {
    event.preventDefault();
    show("Accounts are created by your institution administrator.", "success");
  });

  /* Clear errors as soon as the person starts correcting them */
  [email, password].forEach((input) =>
    input.addEventListener("input", () => {
      if (message.classList.contains("error")) clearMessage();
    })
  );

  /* Check for an existing session on load (e.g., after OAuth redirect) */
  getSession().then((session) => {
    if (session) afterSignIn();
  }).catch(() => {});
})();
