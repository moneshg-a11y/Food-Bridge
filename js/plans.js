import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { doc, getDoc, setDoc, serverTimestamp, collection, query, where, getDocs } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const $ = id => document.getElementById(id);
const PLANS = [
  { id: "free", name: "Free", price: "₹0", features: ["Donation listings", "Nearby matching", "Requests and approvals"] },
  { id: "starter", name: "Pro Starter", price: "₹499/month", features: ["Everything in Free", "Preparation tracking and suggestions", "Category report and CSV download"] },
  { id: "growth", name: "Pro Growth", price: "₹999/month", features: ["Everything in Starter", "Monthly comparison", "Staff accounts (planned)", "Priority support (planned)"] },
  { id: "enterprise", name: "Enterprise", price: "Custom", features: ["Multiple branches (planned)", "Custom roles and integrations (planned)"] }
];
const nameOf = id => PLANS.find(p => p.id === id)?.name || "Free";

function msg(text, error = false) {
  const el = $("pageMessage");
  el.textContent = text;
  el.classList.remove("hidden", "error");
  if (error) el.classList.add("error");
}

$("logoutButton").addEventListener("click", async () => {
  await signOut(auth);
  location.href = "index.html";
});

onAuthStateChanged(auth, async user => {
  if (!user) return void (location.href = "login.html");
  const ref = doc(db, "users", user.uid);

  async function render() {
    const profile = (await getDoc(ref)).data() || {};
    const paid = profile.planRenews && new Date(profile.planRenews) > new Date();
    const current = paid ? profile.plan : "free";
    const trust = profile.role === "trust";

    $("currentPlan").textContent = trust
      ? "Organizations use FoodBridge free. You are never charged for receiving food."
      : `Current plan: ${nameOf(current)}` + (paid ? `, valid until ${new Date(profile.planRenews).toLocaleDateString()}` : "");

    $("planList").replaceChildren(...(trust ? [] : PLANS).map(plan => {
      const card = document.createElement("article");
      card.className = "stat-card";
      card.innerHTML = `<span>${plan.name}</span><strong>${plan.price}</strong><ul>${plan.features.map(f => `<li>${f}</li>`).join("")}</ul>`;
      if (plan.id !== "enterprise") {
        const button = document.createElement("button");
        button.className = "btn btn-primary btn-small";
        button.disabled = plan.id === current;
        button.textContent = plan.id === current ? "Current plan" : "Pay by UPI";
        button.addEventListener("click", () => choose(plan));
        if (plan.id !== "free") card.appendChild(button);
      }
      return card;
    }));

    const payments = (await getDocs(query(collection(db, "payments"), where("ownerId", "==", user.uid)))).docs;
    $("planHistory").replaceChildren(...payments.map(d => {
      const p = d.data(), item = document.createElement("li");
      item.textContent = `${nameOf(p.plan)}, ₹${p.amount}, UTR ${d.id}: ${p.status}`;
      return item;
    }));
  }

  let selected = null;
  function choose(plan) {
    selected = { id: plan.id, amount: plan.id === "starter" ? 499 : 999 };
    $("payTitle").textContent = `Pay ₹${selected.amount} for ${plan.name} (30 days)`;
    $("payQr").src = `images/upi-${plan.id}.png`;
    $("payLink").href = `upi://pay?pa=moneshgaudaam@okaxis&pn=FoodBridge&am=${selected.amount}&cu=INR&tn=FoodBridge%20Pro%20${plan.id}`;
    $("payBox").classList.remove("hidden");
    $("payBox").scrollIntoView();
  }

  $("payForm").addEventListener("submit", async event => {
    event.preventDefault();
    const utr = $("utr").value.trim();
    if (!selected || !/^[0-9]{12}$/.test(utr)) return msg("Enter the 12-digit UTR number from your UPI app.", true);
    try {
      const profile = (await getDoc(ref)).data() || {};
      await setDoc(doc(db, "payments", utr), { ownerId: user.uid, ownerName: profile.name || user.email, plan: selected.id, amount: selected.amount, status: "pending", createdAt: serverTimestamp() });
      event.target.reset();
      $("payBox").classList.add("hidden");
      msg("Submitted. Your plan starts after the admin confirms the money arrived.");
      await render();
    } catch (error) {
      msg("Could not submit. Check that this UTR was not already used. " + error.message, true);
    }
  });

  render().catch(error => msg("Could not load plans: " + error.message, true));
});
