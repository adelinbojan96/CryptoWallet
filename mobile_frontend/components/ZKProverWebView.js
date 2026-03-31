import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

const PROVER_HTML = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <script src="https://cdn.jsdelivr.net/npm/snarkjs@0.5.0/build/snarkjs.min.js"></script>
</head>
<body>
    <script type="module">
        // Folosim un alt CDN mai stabil pentru mobil
        import { buildPoseidon, buildBabyjub, buildPedersenHash } from "https://cdn.jsdelivr.net/npm/circomlibjs@0.1.7/build/circomlibjs.min.js";

        let poseidon, babyJub, pedersen;
        let cachedWasm, cachedZkey;

        const sendLog = (msg) => {
            window.ReactNativeWebView.postMessage(JSON.stringify({ status: 'log', message: msg }));
        };

        // Prindem orice eroare care ar putea opri procesul
        window.onerror = function(message, source, lineno, colno, error) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ 
                status: 'error', 
                message: "CRASH GLOBAL: " + message + " la linia " + lineno 
            }));
            return true;
        };

        async function initCrypto() {
            if (poseidon && babyJub && pedersen) return;
            sendLog("Initalizez motoarele crypto...");
            poseidon = await buildPoseidon();
            babyJub = await buildBabyjub();
            pedersen = await buildPedersenHash();
            sendLog("Motoare crypto gata.");
        }

        async function warmUp(wasmUrl, zkeyUrl) {
            try {
                sendLog("Pornesc descarcarea circuitelor...");
                const [wasmResp, zkeyResp] = await Promise.all([fetch(wasmUrl), fetch(zkeyUrl)]);
                cachedWasm = new Uint8Array(await wasmResp.arrayBuffer());
                cachedZkey = new Uint8Array(await zkeyResp.arrayBuffer());
                await initCrypto();
                sendLog("Circuite gata in RAM. Astept comanda ACCEPT.");
            } catch (e) {
                sendLog("❌ Eroare la warmup: " + e.message);
            }
        }

        function toLittleEndianBits(num, length) {
            let bits = [];
            let n = BigInt(num);
            for (let i = 0; i < length; i++) {
                bits.push(Number(n & 1n));
                n >>= 1n;
            }
            return bits;
        }

        function packBitsToBytes(bits) {
            let bytes = new Uint8Array(bits.length / 8);
            for (let i = 0; i < bytes.length; i++) {
                let b = 0;
                for (let j = 0; j < 8; j++) { if (bits[i * 8 + j]) b |= (1 << j); }
                bytes[i] = b;
            }
            return bytes;
        }

        function getCommitment(tokenId, balance, salt, nonce) {
            const balBits = toLittleEndianBits(balance, 128);
            const saltBits = toLittleEndianBits(salt, 128);
            const msgBuffer = packBitsToBytes([...balBits, ...saltBits]);
            const pPoint = babyJub.unpackPoint(pedersen.hash(msgBuffer));
            const leafHash = poseidon([tokenId, babyJub.F.toObject(pPoint[0]), nonce]);
            return poseidon.F.toString(leafHash);
        }

        function buildTreeAndRoot(leaves) {
            let currentLevel = leaves.map(l => l.toString());
            while (currentLevel.length > 1) {
                let nextLevel = [];
                for (let i = 0; i < currentLevel.length; i += 2) {
                    let left = currentLevel[i];
                    let right = i + 1 < currentLevel.length ? currentLevel[i + 1] : left;
                    nextLevel.push(poseidon.F.toString(poseidon([left, right])));
                }
                currentLevel = nextLevel;
            }
            return currentLevel[0];
        }

        function getMerkleProof(leaves, targetIndex) {
            let pathElements = [], pathIndices = [];
            let currentIndex = parseInt(targetIndex);
            let currentLevel = leaves.map(l => l.toString());
            while (currentLevel.length > 1) {
                let nextLevel = [];
                for (let i = 0; i < currentLevel.length; i += 2) {
                    let left = currentLevel[i], right = i + 1 < currentLevel.length ? currentLevel[i + 1] : left;
                    nextLevel.push(poseidon.F.toString(poseidon([left, right])));
                    if (i === currentIndex || i + 1 === currentIndex) {
                        pathIndices.push(String(currentIndex % 2));
                        pathElements.push(currentIndex % 2 === 0 ? right : left);
                    }
                }
                currentIndex = Math.floor(currentIndex / 2);
                currentLevel = nextLevel;
            }
            while (pathElements.length < 8) { pathElements.push("0"); pathIndices.push("0"); }
            return { pathElements, pathIndices };
        }

        window.document.addEventListener('message', async function(event) {
            const req = JSON.parse(event.data);
            if (req.type === 'WARM_UP') await warmUp(req.wasmUrl, req.zkeyUrl);
            
            if (req.type === 'GENERATE_FULL_PROOF') {
                try {
                    await initCrypto();
                    sendLog("Construiesc input...");
                    const data = req.data;
                    let paddedLeaves = [...data.leaves];
                    while (paddedLeaves.length < 256) paddedLeaves.push("0");

                    sendLog("Calcul Merkle Root initial...");
                    const oldRoot = buildTreeAndRoot(paddedLeaves);
                    
                    sendLog("Generare Merkle Proof Sender...");
                    const sProof = getMerkleProof(paddedLeaves, data.senderAccountId);
                    
                    sendLog("Calcul Commitment Nou Sender...");
                    const newSBal = (BigInt(data.senderBal) - BigInt(data.amount)).toString();
                    const newSenderComm = getCommitment(data.tokenId, newSBal, data.senderSalt, parseInt(data.senderNonce) + 1);
                    
                    sendLog("Generare Merkle Proof Receiver...");
                    let midLeaves = [...paddedLeaves]; 
                    midLeaves[data.senderAccountId] = newSenderComm;
                    const rProof = getMerkleProof(midLeaves, data.receiverAccountId);

                    const tradeInput = {
                        oldRoot: oldRoot.toString(),
                        tokenId: String(data.tokenId),
                        amount: String(data.amount),
                        fee: "0",
                        senderBalance: String(data.senderBal),
                        receiverBalance: String(data.receiverBal),
                        senderNonce: String(data.senderNonce),
                        receiverNonce: String(data.receiverNonce),
                        senderSalt: String(data.senderSalt),
                        receiverSalt: String(data.receiverSalt),
                        senderPathElements: sProof.pathElements,
                        senderPathIndices: sProof.pathIndices,
                        receiverPathElements: rProof.pathElements,
                        receiverPathIndices: rProof.pathIndices
                    };

                    sendLog("Input finalizat. LANSARE snarkjs.fullProve...");
                    
                    // Verificăm dacă avem fișierele
                    if (!cachedWasm || !cachedZkey) throw new Error("Fisierele .wasm sau .zkey lipsesc din RAM!");

                    const { proof, publicSignals } = await snarkjs.groth16.fullProve(tradeInput, cachedWasm, cachedZkey);
                    
                    sendLog("✅ PROOF GENERAT CU SUCCES!");
                    window.ReactNativeWebView.postMessage(JSON.stringify({ 
                        status: 'success', 
                        proof, 
                        publicSignals, 
                        tradeAmount: tradeInput.amount 
                    }));
                } catch (e) {
                    sendLog("❌ EROARE PROVER: " + e.message);
                    window.ReactNativeWebView.postMessage(JSON.stringify({ status: 'error', message: e.toString() }));
                }
            }
        });
    </script>
</body>
</html>
`;

export const ZkProverWebView = forwardRef((props, ref) => {
    const webviewRef = useRef(null);

    useImperativeHandle(ref, () => ({
        generateProof: (tradeData) => {
            return new Promise((resolve, reject) => {
                ref.current.onMessageCallback = (event) => {
                    const response = JSON.parse(event.nativeEvent.data);
                    if (response.status === 'log') console.log("📺 [WebView Log]:", response.message);
                    if (response.status === 'success') resolve(response);
                    if (response.status === 'error') reject(new Error(response.message));
                };
                const payload = JSON.stringify({ type: 'GENERATE_FULL_PROOF', data: tradeData });
                webviewRef.current.injectJavaScript(`window.document.dispatchEvent(new MessageEvent('message', {data: ${JSON.stringify(payload)}})); true;`);
            });
        }
    }));

    return (
        <View style={{ width: 1, height: 1, position: 'absolute', opacity: 0.01 }}>
            <WebView
                ref={webviewRef}
                source={{ html: PROVER_HTML, baseUrl: "http://100.126.72.9:8001" }}
                onLoadEnd={() => {
                    const payload = JSON.stringify({
                        type: 'WARM_UP',
                        wasmUrl: "http://100.126.72.9:8001/static/trade.wasm",
                        zkeyUrl: "http://100.126.72.9:8001/static/trade_final.zkey"
                    });
                    webviewRef.current.injectJavaScript(`window.document.dispatchEvent(new MessageEvent('message', {data: ${JSON.stringify(payload)}})); true;`);
                }}
                onMessage={(event) => ref.current?.onMessageCallback?.(event)}
                javaScriptEnabled={true}
                domStorageEnabled={true}
            />
        </View>
    );
});