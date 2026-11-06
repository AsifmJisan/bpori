
/* ==========================================
   BPORI - MAIN JAVASCRIPT
   File: script.js
   ========================================== */

"use strict";

// ==========================================
// ELEMENTS
// ==========================================

const loginForm = document.getElementById("loginForm");
const passwordInput = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");
const googleLogin = document.getElementById("googleLogin");
const forgotPassword = document.getElementById("forgotPassword");
const createAccount = document.getElementById("createAccount");
const messageBox = document.getElementById("message");

// ==========================================
// MESSAGE SYSTEM
// ==========================================

function showMessage(message, type = "info") {
  if (!messageBox) return;

  messageBox.textContent = message;
  messageBox.style.display = "block";

  messageBox.dataset.type = type;

  messageBox.setAttribute("role", "status");
}

// ==========================================
// PASSWORD VISIBILITY
// ==========================================

if (togglePassword && passwordInput) {
  togglePassword.addEventListener("click", () => {
    const isHidden = passwordInput.type === "password";

    passwordInput.type = isHidden ? "text" : "password";

    togglePassword.textContent = isHidden ? "Hide" : "Show";
    togglePassword.setAttribute(
      "aria-label",
      isHidden ? "Hide password" : "Show password"
    );
  });
}

// ==========================================
// LOGIN FORM
// ==========================================

if (loginForm) {
  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const email = document.getElementById("email")?.value.trim();
    const password = passwordInput?.value;

    if (!email || !password) {
      showMessage("Please enter your email and password.", "error");
      return;
    }

    /*
      SUPABASE INTEGRATION WILL BE ADDED HERE.

      Future:
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      });
    */

    showMessage(
      "Login interface is ready. Authentication is not connected yet.",
      "info"
    );
  });
}

// ==========================================
// GOOGLE LOGIN
// ==========================================

if (googleLogin) {
  googleLogin.addEventListener("click", () => {

    /*
      SUPABASE GOOGLE OAUTH WILL BE ADDED HERE.

      Future:
      await supabase.auth.signInWithOAuth({
        provider: "google"
      });
    */

    showMessage(
      "Google sign-in will be activated after Supabase setup.",
      "info"
    );
  });
}

// ==========================================
// FORGOT PASSWORD
// ==========================================

if (forgotPassword) {
  forgotPassword.addEventListener("click", (event) => {
    event.preventDefault();

    showMessage(
      "Password recovery will be connected through Supabase.",
      "info"
    );
  });
}

// ==========================================
// CREATE ACCOUNT
// ==========================================

if (createAccount) {
  createAccount.addEventListener("click", (event) => {
    event.preventDefault();

    showMessage(
      "Registration page is coming next.",
      "info"
    );
  });
}

// ==========================================
// REMEMBER ME
// ==========================================

const rememberCheckbox = document.getElementById("remember");

if (rememberCheckbox) {
  rememberCheckbox.addEventListener("change", () => {
    if (rememberCheckbox.checked) {
      showMessage(
        "Remember me selected. Persistent login will be handled securely by Supabase."
      );
    }
  });
}

// ==========================================
// INITIALIZATION
// ==========================================

document.addEventListener("DOMContentLoaded", () => {
  console.log("Bpori application initialized.");
  console.log("Version: 1.0.0");
});
