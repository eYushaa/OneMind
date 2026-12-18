const startButton = document.querySelector('#start');
const resetButton = document.querySelector('#reset');

startButton.addEventListener('click', () => {
    if (!left) left = 1500;
    running = !running;
    end = Date.now() + left * 1000;
    startButton.textContent = running ? 'Pause' : 'Start';
    update();
});
resetButton.addEventListener('click', () => {
    running = false;
    left = 1500;
    startButton.textContent = 'Start';
    update();
});
