// Add to the END of your existing script.js (convert its <script> tag to type="module"
// or load this as a separate <script type="module">). Adjust the element IDs to match
// your existing login form. It changes NO design/markup.
import { signIn, signUp, signOut, sendPasswordReset, signInWithGoogle, getSession } from './auth.js';

// Login:     const { error } = await signIn(email, password);
// Register:  const { error } = await signUp(email, password, fullName);   // email confirmation required
// Forgot:    await sendPasswordReset(email);  // always show a neutral "if the email exists, a link was sent"
// Google:    await signInWithGoogle();        // only after Google provider is enabled in Dashboard
// Logout:    await signOut();
// Guard:     if (!(await getSession())) { /* show login */ }
