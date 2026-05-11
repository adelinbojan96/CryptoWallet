import 'react-native-get-random-values';
import { Buffer } from 'buffer';

global.Buffer = Buffer;

if (typeof global.process === 'undefined') {
    global.process = require('process');
}
if (!global.process.version) {
    global.process.version = 'v10.0.0'; 
}

import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(App);