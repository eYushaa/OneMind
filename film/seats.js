const map = document.querySelector('#map')
const preview = document.querySelector('#preview')
const choice = document.querySelector('#choice')
const amount = document.querySelector('output')
const tickets = document.querySelector('#tickets')
const taken = ['A1','A2','A6','A7','A8','B3','B8','C1','C2','C9','D6','D7']
const seats = []

function update() {
  const total = totalFor(seats)
  amount.value = formatUSD(total)
  choice.textContent = seats.join('  +  ') || formatUSD(price) + ' per seat'
  preview.disabled = seats.length === 0
}

for (const row of 'ABCD') {
  for (let n = 1; n <= 10; n++) {
    const id = row + n
    const seat = document.createElement('button')
    seat.disabled = taken.includes(id)
    seat.textContent = seat.disabled ? '' : id
    seat.setAttribute('aria-label', id)
    seat.setAttribute('aria-pressed', 'false')
    seat.onclick = () => {
      const index = seats.indexOf(id)
      if (index < 0) seats.push(id)
      else seats.splice(index, 1)
      seat.setAttribute('aria-pressed', String(index < 0))
      update()
    }
    map.append(seat)
  }
}

const picker = document.querySelector('section')
preview.onclick = () => {
  tickets.querySelector('h3').textContent = seats.join(' + ') + '    /    ' + amount.value
  picker.hidden = true
  tickets.hidden = false
}
document.querySelector('#back').onclick = () => {
  tickets.hidden = true
  picker.hidden = false
}
update()
