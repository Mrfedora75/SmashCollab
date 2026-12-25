/**
 * Self-serve account deletion in the browser.
 *
 * 1. Ask the server to wipe Firestore data the client cannot delete (matches,
 *    messages, inbound swipes, YouTube/Plus records).
 * 2. Delete the Firebase Auth user, prompting a Google re-sign-in when Firebase
 *    requires a recent login.
 * 3. Clear Plus/session cookies and local storage, then send the visitor home.
 */
import { deleteUser, reauthenticateWithPopup, type User } from "firebase/auth";
import { collection, deleteDoc, doc, getDocs, query, where, writeBatch } from "firebase/firestore";
import { firebaseAuth, firebaseDb } from "@/lib/firebase";
import { googleProviderFor } from "@/lib/firebase-user";
import { clearLoginHint } from "@/lib/login-hint";
import { clearPlusLocal } from "@/lib/youtube/plus-client";
import { clearServerSession, clearSessionStorageOnly, SESSION_KEY } from "@/lib/youtube/client-logout";

export const DELETE_CONFIRM_WORD = "DELETE";
export const ACCOUNT_DELETED_PATH = "/?deleted=1";

export function isDeleteConfirmation(value: string): boolean {
  return value.trim() === DELETE_CONFIRM_WORD;
}

function authCode(error: unknown): string {
  return error && typeof error === "object" && "code" in error ? String(error.code) : "";
}

async function wipeOwnClientData(uid: string): Promise<void> {
  const db = await firebaseDb();
  if (!db) return;
  const snap = await getDocs(query(collection(db, "swipes"), where("from", "==", uid)));
  const ids = snap.docs.map((item) => item.id);
  for (let i = 0; i < ids.length; i += 400) {
    const batch = writeBatch(db);
    for (const id of ids.slice(i, i + 400)) batch.delete(doc(db, "swipes", id));
    await batch.commit();
  }
  await deleteDoc(doc(db, "users", uid)).catch(() => {});
}

async function requestServerWipe(user: User): Promise<"ok" | "unconfigured"> {
  const token = await user.getIdToken();
  const res = await fetch("/api/account/delete", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ confirm: DELETE_CONFIRM_WORD }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; storage?: string };
  if (res.ok && data.ok === true) return "ok";
  if (res.status === 503 && data.storage === "unconfigured") return "unconfigured";
  throw new Error(data.error || `Could not delete your account (${res.status}).`);
}

async function deleteAuthUser(user: User): Promise<void> {
  try {
    await deleteUser(user);
    return;
  } catch (error) {
    if (authCode(error) !== "auth/requires-recent-login") throw error;
  }
  try {
    await reauthenticateWithPopup(user, googleProviderFor(user.email));
  } catch (error) {
    const code = authCode(error);
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      throw new Error("Google sign-in was cancelled. Your Smash Collab data is already removed; sign in with Google again to finish deleting the login.");
    }
    if (code === "auth/popup-blocked") {
      throw new Error("Your browser blocked the Google sign-in window. Allow pop-ups, then try Delete account again.");
    }
    throw error;
  }
  const auth = await firebaseAuth();
  const current = auth?.currentUser;
  if (!current) throw new Error("Sign in with Google again to finish deleting your account.");
  await deleteUser(current);
}

async function clearDeletedAccountSession(): Promise<void> {
  await clearServerSession();
  clearSessionStorageOnly();
  clearPlusLocal();
  clearLoginHint();
  try {
    localStorage.setItem(SESSION_KEY, "0");
  } catch {
    // storage may be unavailable
  }
}

/**
 * Delete the signed-in account. `confirmText` must be exactly DELETE.
 * On success the page navigates to the landing page with a confirmation flag.
 */
export async function deleteOwnAccount(confirmText: string): Promise<void> {
  if (!isDeleteConfirmation(confirmText)) throw new Error("Type DELETE to confirm.");
  const auth = await firebaseAuth();
  const user = auth?.currentUser;
  if (!auth || !user) throw new Error("Sign in again to delete your account.");

  const wipe = await requestServerWipe(user);
  if (wipe === "unconfigured") {
    await wipeOwnClientData(user.uid);
  }

  await deleteAuthUser(user);
  await clearDeletedAccountSession();
  window.location.assign(ACCOUNT_DELETED_PATH);
}
