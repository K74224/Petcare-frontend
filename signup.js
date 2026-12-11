document.getElementById("signupForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const name = document.getElementById("signupName").value.trim();
  const email = document.getElementById("signupEmail").value.trim();
  const password = document.getElementById("signupPassword").value;

  const nameErr = document.getElementById("nameErr");
  const emailErr = document.getElementById("signupEmailErr");
  const passErr = document.getElementById("signupPassErr");
  let valid = true;

  if (name.length < 2) {
    nameErr.innerText = "Name too short";
    valid = false;
  } else nameErr.innerText = "";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    emailErr.innerText = "Invalid email";
    valid = false;
  } else emailErr.innerText = "";

  const strong = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/;
  if (!strong.test(password)) {
    passErr.innerText = "8+ chars with upper, lower, number and special character";
    valid = false;
  } else if (new TextEncoder().encode(password).byteLength > 72) {
    passErr.innerText = "Use at most 72 bytes for the password.";
    valid = false;
  } else passErr.innerText = "";

  if (!valid) return;

  const button = e.currentTarget.querySelector("button[type=submit]");
  if (button.disabled) return;
  button.disabled = true;

  try {
    const res = await fetch(`${API}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ username: name, email, password })
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok) {
      if (!getReturnPage()) setReturnPage("pets");
      window.location.href = "home.html";
    } else {
      passErr.innerText = data.message || "Signup failed";
    }
  } catch (err) {
    console.error(err);
    passErr.innerText = "Could not connect to server. Is the backend running?";
  } finally {
    button.disabled = false;
  }
});
