const clock = document.querySelector('output')
const sun = document.querySelector('#sun')
const start = document.querySelector('#start')
function sessionMs(mode) {
  const minutes = mode === "break" ? 5 : 25
  return minutes * 60_000
}

let duration = sessionMs("focus")
let remaining = duration
let deadline = 0

function refreshClock() {
  if (deadline) remaining = Math.max(0, deadline - Date.now())
  const seconds = Math.ceil(remaining / 1000)
  const digits = [Math.floor(seconds / 60), seconds % 60]
  clock.value = digits.map(n => String(n).padStart(2, '0')).join(':')
  sun.style.setProperty('--altitude', -83 * (1 - remaining / duration) + 'px')
  if (!remaining) deadline = 0
  start.textContent = deadline ? 'Pause' : remaining < duration && remaining ? 'Resume' : 'Start'
}

function resetTimer() {
  deadline = 0
  remaining = duration
  refreshClock()
}

setInterval(refreshClock, 125)
refreshClock()
