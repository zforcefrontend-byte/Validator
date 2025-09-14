/* ===============================
   Jharkhand Certificate Authenticity Platform - Demo Prototype
   Author: Your Team
   =============================== */

// ---------- GLOBAL STATE ----------
let registryData = [];
let verifications = [];
let alerts = [];
let blockchain = JSON.parse(localStorage.getItem("blockchain") || "[]");

// ---------- OCR EXTRACTION ----------
async function extractTextFromFile(file) {
	if (file.type === "application/pdf") {
		// For demo, treat PDFs as plain text (in production use pdf.js + tesseract)
		return await file.text();
	} else {
		// OCR for images
		const { data } = await Tesseract.recognize(file, "eng", {
			logger: (m) => console.log(m),
		});
		return data.text;
	}
}

// ---------- FIELD PARSING (improved) ----------
function parseCertificateText(text) {
	const fields = {};
	const lines = text.split("\n").map(l => l.trim()).filter(Boolean);

	lines.forEach((line) => {
		// Name of the Candidate
		if (/name\s+of\s+the\s+candidate/i.test(line)) {
			fields.name = line.split(/candidate/i)[1]?.trim();
		}
		// Register / Roll Number
		if (/register\s*number/i.test(line)) {
			fields.rollNumber = line.split(/number/i)[1]?.trim();
		}
		if (/roll\s*no/i.test(line)) {
			fields.rollNumber = line.split(/:/i)[1]?.trim();
		}
		// Certificate ID (S.No or Certificate Id)
		if (/s\.?no|certificate\s*id/i.test(line)) {
			fields.certificateId = line.split(/:|-/)[1]?.trim();
		}
		// Course / Branch of Study
		if (/branch\s*of\s*study/i.test(line)) {
			fields.course = line.split(/study/i)[1]?.trim();
		}
		if (/course/i.test(line)) {
			fields.course = line.split(/course/i)[1]?.trim();
		}
		// Year / Exam
		if (/month\s*&?\s*year|year\s*of\s*exam/i.test(line)) {
			fields.year = line.split(/exam/i)[1]?.trim();
		}
		// Marks / GPA / CGPA
		if (/total\s*marks|gpa|cgpa/i.test(line)) {
			fields.totalMarks = line.replace(/.*:/, "").trim();
		}
		// Institution
		if (/college|university|institution/i.test(line)) {
			fields.institution = line;
		}
	});

	return fields;
}

// ---------- VERIFICATION ----------
function verifyCertificate(extracted) {
	let status = "ok";
	let reasons = [];

	if (!registryData.length) {
		status = "bad";
		reasons.push("No registry data uploaded");
		return { status, reasons };
	}

	const match = registryData.find(
		(rec) =>
			rec.rollNumber === extracted.rollNumber &&
			rec.certificateId === extracted.certificateId
	);

	if (!match) {
		status = "bad";
		reasons.push("Certificate not found in registry");
	} else {
		// Check for mismatches
		Object.keys(extracted).forEach((key) => {
			if (extracted[key] && match[key] && extracted[key] !== match[key]) {
				status = "bad";
				reasons.push(`Mismatch in ${key}`);
			}
		});
	}

	return { status, reasons };
}

// ---------- RENDER RESULTS ----------
function renderResults(extracted, verification, rawText = "") {
	const resultsDiv = document.getElementById("results");
	resultsDiv.innerHTML = "";

	const statusEl = document.createElement("div");
	statusEl.className = `status ${verification.status}`;
	statusEl.textContent =
		verification.status === "ok" ? "Valid Certificate" : "Invalid Certificate";
	resultsDiv.appendChild(statusEl);

	const kv = document.createElement("div");
	kv.className = "kv";
	Object.keys(extracted).forEach((key) => {
		const k = document.createElement("div");
		k.className = "k";
		k.textContent = key;
		const v = document.createElement("div");
		v.textContent = extracted[key] || "-";
		kv.appendChild(k);
		kv.appendChild(v);
	});
	resultsDiv.appendChild(kv);

	if (verification.reasons.length) {
		const ul = document.createElement("ul");
		verification.reasons.forEach((r) => {
			const li = document.createElement("li");
			li.textContent = r;
			ul.appendChild(li);
		});
		resultsDiv.appendChild(ul);
	}

	// Debug panel: raw OCR text
	if (rawText) {
		const pre = document.createElement("pre");
		pre.style.background = "#f9fafb";
		pre.style.padding = "10px";
		pre.style.marginTop = "10px";
		pre.style.maxHeight = "200px";
		pre.style.overflowY = "auto";
		pre.textContent = rawText;
		resultsDiv.appendChild(pre);
	}
}

// ---------- REGISTRY UPLOAD ----------
document
	.getElementById("upload-registry-form")
	.addEventListener("submit", async (e) => {
		e.preventDefault();
		const file = document.getElementById("registry-input").files[0];
		if (!file) return;

		if (file.type === "application/json") {
			const text = await file.text();
			registryData = JSON.parse(text);
		} else {
			const text = await file.text();
			const rows = text.split("\n").map((r) => r.split(","));
			const headers = rows[0];
			registryData = rows.slice(1).map((r) => {
				const obj = {};
				headers.forEach((h, i) => (obj[h.trim()] = r[i]?.trim()));
				return obj;
			});
		}

		// Render preview
		const preview = document.getElementById("registry-preview");
		preview.innerHTML = "<pre>" + JSON.stringify(registryData, null, 2) + "</pre>";
	});

// ---------- VERIFY FORM ----------
document
	.getElementById("verify-form")
	.addEventListener("submit", async (e) => {
		e.preventDefault();
		const file = document.getElementById("file-input").files[0];
		const pasted = document.getElementById("pasted-text").value;

		let text = "";
		if (file) {
			text = await extractTextFromFile(file);
		} else if (pasted) {
			text = pasted;
		} else {
			alert("Please upload a file or paste text");
			return;
		}

		const extracted = parseCertificateText(text);
		const verification = verifyCertificate(extracted);

		renderResults(extracted, verification, text);

		// Save stats
		verifications.push({ extracted, verification });
		if (verification.status === "bad") {
			alerts.push(
				`[${new Date().toLocaleString()}] Invalid certificate attempted`
			);
		}
		updateStats();
		renderAlerts();

		// Blockchain anchoring (demo)
		const hash = btoa(JSON.stringify(extracted));
		blockchain.push({ hash, ts: Date.now() });
		localStorage.setItem("blockchain", JSON.stringify(blockchain));
	});

// ---------- CLEAR BUTTON ----------
document.getElementById("btn-clear").addEventListener("click", () => {
	document.getElementById("file-input").value = "";
	document.getElementById("pasted-text").value = "";
	document.getElementById("results").innerHTML =
		'<div class="placeholder">No results yet.</div>';
});

// ---------- STATS & CHART ----------
function updateStats() {
	document.getElementById("stat-total").textContent = verifications.length;
	document.getElementById("stat-valid").textContent = verifications.filter(
		(v) => v.verification.status === "ok"
	).length;
	document.getElementById("stat-flagged").textContent = verifications.filter(
		(v) => v.verification.status === "bad"
	).length;

	if (window.verificationChart) {
		window.verificationChart.data.datasets[0].data = [
			verifications.filter((v) => v.verification.status === "ok").length,
			verifications.filter((v) => v.verification.status === "bad").length,
		];
		window.verificationChart.update();
	}
}

function renderAlerts() {
	const ul = document.getElementById("alerts");
	ul.innerHTML = "";
	alerts.slice(-5).forEach((a) => {
		const li = document.createElement("li");
		li.textContent = a;
		ul.appendChild(li);
	});
}

function initChart() {
	const ctx = document.getElementById("verificationsChart").getContext("2d");
	window.verificationChart = new Chart(ctx, {
		type: "doughnut",
		data: {
			labels: ["Valid", "Invalid"],
			datasets: [
				{
					data: [0, 0],
					backgroundColor: ["#10b981", "#ef4444"],
				},
			],
		},
	});
}
initChart();

// ---------- LOGIN / SIGNUP FUNCTIONALITY ----------
const loginModal = document.getElementById("login-modal");
const signupModal = document.getElementById("signup-modal");
const showSignup = document.getElementById("show-signup");
const showLogin = document.getElementById("show-login");

// Retrieve users from localStorage or initialize
let users = JSON.parse(localStorage.getItem("users")) || [];

// Save users back to localStorage
function saveUsers() {
	localStorage.setItem("users", JSON.stringify(users));
}

// Always show login modal on startup + hide background
loginModal.classList.remove("hidden");
document.body.classList.add("modal-open");

// Switch to signup
showSignup.addEventListener("click", (e) => {
	e.preventDefault();
	loginModal.classList.add("hidden");
	signupModal.classList.remove("hidden");
	document.body.classList.add("modal-open");
});

// Switch to login
showLogin.addEventListener("click", (e) => {
	e.preventDefault();
	signupModal.classList.add("hidden");
	loginModal.classList.remove("hidden");
	document.body.classList.add("modal-open");
});

// LOGIN FORM SUBMISSION
document.getElementById("login-form").addEventListener("submit", (e) => {
	e.preventDefault();
	const email = document.getElementById("login-email").value.trim();
	const password = document.getElementById("login-password").value.trim();

	const user = users.find((u) => u.email === email && u.password === password);
	if (!user) {
		alert("Invalid email or password.");
		return;
	}

	// ✅ Save user
	localStorage.setItem("currentUser", email);

	// ✅ Hide modal completely
	document.getElementById("login-modal").classList.add("hidden");

	// ✅ Show main content again
	document.body.classList.remove("modal-open");

	// ✅ Update profile dropdown
	document.getElementById("profile-email").textContent = email;

	alert(`Welcome back, ${email}!`);
});

// SIGNUP FORM SUBMISSION
document.getElementById("signup-form").addEventListener("submit", (e) => {
	e.preventDefault();
	const email = document.getElementById("signup-email").value.trim();
	const password = document.getElementById("signup-password").value.trim();

	if (!email || !password) {
		alert("Please enter both email and password.");
		return;
	}

	const exists = users.some((u) => u.email === email);
	if (exists) {
		alert("Email already registered.");
		return;
	}

	users.push({ email, password });
	saveUsers();
	alert("Account created successfully! Please log in.");

	// Switch back to login modal (still hide background)
	signupModal.classList.add("hidden");
	loginModal.classList.remove("hidden");
	document.body.classList.add("modal-open");
});

// GOOGLE BUTTONS (placeholders)
document.getElementById("login-google").addEventListener("click", () => {
	alert("Google login clicked! Implement OAuth integration here.");
});

document.getElementById("signup-google").addEventListener("click", () => {
	alert("Google signup clicked! Implement OAuth integration here.");
});

// PROFILE DROPDOWN TOGGLE
const profileBtn = document.getElementById("profile-btn");
const profileMenu = document.getElementById("profile-menu");
profileBtn.addEventListener("click", () => {
	profileMenu.classList.toggle("hidden");
});

// LOGOUT
document.getElementById("logout-btn").addEventListener("click", () => {
	localStorage.removeItem("currentUser");
	profileMenu.classList.add("hidden");
	loginModal.classList.remove("hidden");
	document.body.classList.add("modal-open");
});
