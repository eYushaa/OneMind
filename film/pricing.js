const price = 48

function totalFor(seats) {
  return seats.length * price
}

function formatUSD(amount) {
  return '$' + amount.toLocaleString('en-US')
}
