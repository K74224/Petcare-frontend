const API = `http://${window.location.hostname || '127.0.0.1'}:5000`;

function esc(value) {
  const d = document.createElement('div');
  if (value === null || value === undefined) {
    d.textContent = '';
  } else {
    d.textContent = value;
  }
  return d.innerHTML;
}

const RETURN_COOKIE = "kindred_return";
const returnPagePattern = /^(?:appointments|pets|account|admin|booking(?::[1-9]\d{0,9})?)$/;

function getReturnPage() {
  for (const item of document.cookie.split(";")) {
    const cookie = item.trim();
    if (cookie.startsWith(RETURN_COOKIE + "=")) {
      const value = cookie.slice(RETURN_COOKIE.length + 1);
      if (returnPagePattern.test(value)) return value;
      return "";
    }
  }
  return "";
}

function setReturnPage(page = "") {
  let value = "";
  let maxAge = 0;
  if (returnPagePattern.test(page)) {
    value = page;
    maxAge = 300;
  }
  let cookie = RETURN_COOKIE + "=" + value + "; Path=/; SameSite=Lax; Max-Age=" + maxAge;
  if (window.location.protocol === "https:") cookie += "; Secure";
  document.cookie = cookie;
}
