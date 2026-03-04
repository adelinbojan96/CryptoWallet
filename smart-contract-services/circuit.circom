pragma circom 2.0.0;

template SimpleHash() {
    signal input secret;
    signal output publicHash;

    publicHash <== secret * secret;
}

component main = SimpleHash();