// The clock of a hidden page (director.js): a tick every `event.data` ms, 0 to stop. Browsers slow a hidden page's own
// timers to one a second, then one a minute; a worker's keep their time. Never in the page's own script.
let timer = 0;
self.onmessage = event => { clearInterval(timer); timer = event.data > 0 ? setInterval(() => self.postMessage(0), event.data) : 0; };
