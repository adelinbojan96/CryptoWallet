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
<body style="background-color: #0F1B2D;">
    <script>
        const sendLog = (msg) => { window.ReactNativeWebView.postMessage(JSON.stringify({ status: 'log', message: msg })); };
        window.onerror = function(m, s, l, c, e) { sendLog("❌ CRASH JS: " + m + " la linia " + l); return true; };

        sendLog("🟢 [WEBVIEW-INTERN]: Motorul HTML a pornit!");

        let cachedWasm, cachedZkey;

        async function warmUp(wasmUrl, zkeyUrl) {
            try {
                sendLog("⌛ [WEBVIEW-INTERN]: Descarc circuitele ZK...");
                const [wasmResp, zkeyResp] = await Promise.all([fetch(wasmUrl), fetch(zkeyUrl)]);
                
                if (!wasmResp.ok || !zkeyResp.ok) throw new Error("Fisiere lipsa");
                
                cachedWasm = new Uint8Array(await wasmResp.arrayBuffer());
                cachedZkey = new Uint8Array(await zkeyResp.arrayBuffer());
                sendLog("🚀 [WEBVIEW-INTERN]: WARM-UP COMPLET");
            } catch (e) {
                sendLog("❌ [WEBVIEW-INTERN]: Eroare Descarcare: " + e.message);
            }
        }

        window.document.addEventListener('message', async function(event) {
            try {
                const req = JSON.parse(event.data);

                if (req.type === 'WARM_UP') {
                    await warmUp(req.wasmUrl, req.zkeyUrl);
                }
                
                if (req.type === 'GENERATE_FULL_PROOF') {
                    const data = req.data;
            
                    if (!cachedWasm || !cachedZkey) {
                        throw new Error("Circuitele nu sunt incarcate!");
                    }

                    const tradeInput = {
                        oldRoot: String(data.oldRoot),
                        tokenId: String(data.tokenId),
                        amount: String(data.amount),
                        fee: "0",
                        senderBalance: String(data.senderBal),
                        receiverBalance: String(data.receiverBal),
                        senderNonce: String(data.senderNonce),
                        receiverNonce: String(data.receiverNonce),
                        senderSalt: String(data.senderSalt),
                        receiverSalt: String(data.receiverSalt),
                        senderPathElements: data.senderPathElements,
                        senderPathIndices: data.senderPathIndices,
                        receiverPathElements: data.receiverPathElements,
                        receiverPathIndices: data.receiverPathIndices
                    };
            
                    sendLog("⚡ [WEBVIEW-INTERN]: Pornesc SnarkJS FullProve...");
                    const startTime = Date.now();
                    
                    const { proof, publicSignals } = await window.snarkjs.groth16.fullProve(
                        tradeInput, 
                        cachedWasm, 
                        cachedZkey
                    );
                    
                    const duration = (Date.now() - startTime) / 1000;
                    sendLog("✅ [WEBVIEW-INTERN]: Dovada in " + duration + "s");

                    window.ReactNativeWebView.postMessage(JSON.stringify({ 
                        status: 'success', 
                        proof, 
                        publicSignals 
                    }));
                }
            } catch (e) {
                sendLog("❌ [WEBVIEW-INTERN]: EROARE: " + e.message);
                window.ReactNativeWebView.postMessage(JSON.stringify({ status: 'error', message: e.message }));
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
                    if (response.status === 'success') resolve(response);
                    if (response.status === 'error') reject(new Error(response.message));
                };

                console.log("📱 [RN]: Trimit comanda de GENERARE DOVADA...");
                const payload = JSON.stringify({ type: 'GENERATE_FULL_PROOF', data: tradeData });
                webviewRef.current.injectJavaScript(`window.document.dispatchEvent(new MessageEvent('message', {data: ${JSON.stringify(payload)}})); true;`);
            });
        }
    }));

    return (
        <View style={{ width: 10, height: 10, position: 'absolute', opacity: 0.1 }}>
            <WebView
                ref={webviewRef}
                source={{ html: PROVER_HTML, baseUrl: "http://100.126.72.9:8001" }}
                onLoadEnd={() => {
                    console.log("📱 [RN]: HTML incarcat! Trimit WARM_UP...");
                    const payload = JSON.stringify({
                        type: 'WARM_UP',
                        wasmUrl: "http://100.126.72.9:8001/static/trade.wasm",
                        zkeyUrl: "http://100.126.72.9:8001/static/trade_final.zkey"
                    });
                    webviewRef.current.injectJavaScript(`window.document.dispatchEvent(new MessageEvent('message', {data: ${JSON.stringify(payload)}})); true;`);
                }}
                onMessage={(event) => {
                    try {
                        const data = JSON.parse(event.nativeEvent.data);
                        if (data.status === 'log') {
                            console.log("🛠️", data.message);
                        }
                        if (ref.current?.onMessageCallback) {
                            ref.current.onMessageCallback(event);
                        }
                    } catch (e) {}
                }}
                javaScriptEnabled={true}
                domStorageEnabled={true}
            />
        </View>
    );
});