let left = 1500;
let running = false;

function update() {
    const minutes = Math.floor(left / 60);
    const seconds = left % 60;
    const progress = (left / 1500) * 100;
    document.getElementById('output').textContent =
        [minutes, seconds].map(v => String(v).padStart(2, '0')).join(':');
    document.querySelector('section').style.setProperty('--progress', progress + '%');
    if (!left) {
        running = false;
        document.querySelector('#start').textContent = 'Start';
    }
}

let end = 0;
setInterval(() => {
    if (!running) return;
    left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    update();
}, 100);
update();
