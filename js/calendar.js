const today = new Date();
const month = String(today.getMonth() + 1).padStart(2, "0");
const day = String(today.getDate()).padStart(2, "0");
const todayLink = document.querySelector(`[data-date="${today.getFullYear()}-${month}-${day}"]`);

if (todayLink) {
  todayLink.setAttribute("aria-current", "date");
}
