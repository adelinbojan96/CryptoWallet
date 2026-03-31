module.exports = class Worker {
    constructor() {
        console.warn("ZK Prover: Web Workers are not natively supported in this RN thread. Falling back to single-thread math.");
    }
    postMessage() {}
    terminate() {}
    addEventListener() {}
    removeEventListener() {}
};