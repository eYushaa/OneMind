const depot = {name:'Depot', x:150, y:395}
const stops = [
  {name:'Harbor House', x:665, y:520},
  {name:'North Market', x:275, y:145},
  {name:'Civic Hall', x:380, y:365},
  {name:'East Plaza', x:650, y:200},
  {name:'Cedar Park', x:260, y:610}
]

// Estimate grid distance in km, including the trip back to the depot.
function distance(a, b) {
  return (Math.abs(a.x-b.x) + Math.abs(a.y-b.y)) / 100
}

function lengthKm(order) {
  let km = 0, prev = depot
  for (const stop of order) {
    km += distance(prev, stop)
    prev = stop
  }
  return km + distance(prev, depot)
}

function bestRoute(stops) {
  let best = stops.slice()
  function visit(path, pending) {
    if (!pending.length && lengthKm(path) < lengthKm(best)) best = path
    for (const stop of pending) {
      visit([...path, stop], pending.filter(s => s !== stop))
    }
  }
  visit([], stops)
  return best
}
