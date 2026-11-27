import {
  getSession, getMyProfile, getMyMemberships, signOut
} from "./auth.js";

const ROLE_LABELS = {
  super_admin: "Super Admin",
  institution_admin: "Institution Admin",
  teacher: "Teacher",
  data_entry: "Data Entry"
};

function formatRole(role) {
  return ROLE_LABELS[role] || role;
}

(async () => {
  "use strict";

  const roleBadge = document.getElementById("roleBadge");
  const welcomeTitle = document.getElementById("welcomeTitle");
  const userEmail = document.getElementById("userEmail");
  const metaRole = document.getElementById("metaRole");
  const metaInstitution = document.getElementById("metaInstitution");
  const metaStatus = document.getElementById("metaStatus");
  const signOutBtn = document.getElementById("signOutBtn");

  signOutBtn.addEventListener("click", async () => {
    signOutBtn.disabled = true;
    await signOut();
    location.replace("./");
  });

  const session = await getSession();
  if (!session) {
    location.replace("./");
    return;
  }

  const [profile, memberships] = await Promise.all([
    getMyProfile(),
    getMyMemberships()
  ]);

  if (!memberships.length) {
    await signOut();
    location.replace("./");
    return;
  }

  const primary = memberships[0];
  const displayName =
    (profile && profile.full_name && profile.full_name.trim()) ||
    (session.user.user_metadata && session.user.user_metadata.full_name) ||
    session.user.email.split("@")[0];

  const roleText = formatRole(primary.role);

  welcomeTitle.textContent = `Welcome back, ${displayName}!`;
  userEmail.textContent = session.user.email || "";
  roleBadge.textContent = roleText;
  metaRole.textContent = roleText;
  metaInstitution.textContent = primary.institution_id || "Global / Platform";
  metaStatus.textContent = primary.is_active ? "Active" : "Inactive";
})();
