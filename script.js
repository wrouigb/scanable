document.addEventListener("DOMContentLoaded", () => {
  // Eye toggle for card number on the licence details view
  const toggleEye = document.getElementById("toggleEye");
  const eyeIcon = document.getElementById("eyeIcon");
  const cardNumber = document.getElementById("cardNumber");

  if (toggleEye && eyeIcon && cardNumber) {
    let visible = false;

    toggleEye.addEventListener("click", () => {
      visible = !visible;

      if (visible) {
        cardNumber.textContent = cardNumber.dataset.real || cardNumber.textContent;
        eyeIcon.src = "Hiden.png"; // open eye
        eyeIcon.alt = "Hide card number";
      } else {
        cardNumber.textContent = "••••••••••••";
        eyeIcon.src = "close.png"; // closed eye
        eyeIcon.alt = "Show card number";
      }
    });
  }
});
