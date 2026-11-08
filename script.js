/* Bpori login page
   Front-end behaviour only. Real sign-in is added when Supabase is connected:
   look for the "SUPABASE" comments below. */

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
      /* SUPABASE: replace this block with
         const { error } = await supabase.auth.signInWithPassword({ email: emailValue, password: passwordValue });
         if (error) throw error;
         then redirect to the dashboard for the user's role. */
      await new Promise((resolve) => setTimeout(resolve, 600));
      show("Prototype only: sign-in is not connected yet.", "error");
    } catch (err) {
      show(err.message || "Sign in failed. Check your details and try again.", "error");
    } finally {
      setBusy(false);
    }
  });

  /* ---------- Forgot password ---------- */
  forgot.addEventListener("click", (event) => {
    event.preventDefault();
    clearMessage();

    if (!EMAIL_RE.test(email.value.trim())) {
      show("Enter your email address first, then choose Forgot password.", "error");
      email.focus();
      return;
    }

    /* SUPABASE: await supabase.auth.resetPasswordForEmail(email.value.trim(),
       { redirectTo: "https://www.bpori.com/reset-password" }); */
    show("Prototype only: password reset is not connected yet.", "error");
  });

  /* ---------- Google ---------- */
  google.addEventListener("click", () => {
    clearMessage();
    /* SUPABASE: await supabase.auth.signInWithOAuth({ provider: "google",
       options: { redirectTo: "https://www.bpori.com/" } }); */
    show("Prototype only: Google sign-in is not connected yet.", "error");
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
})();
