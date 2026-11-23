# CryptoWallet
Start the client (RN): HOST=100.126.72.9 REACT_NATIVE_PACKAGER_HOSTNAME=100.126.72.9 npx expo start

COMANDA LUI ZEUS PENTRU ARCH LINUX CAND FOLOSESC GANACHE: 
sudo ufw disable
sudo systemctl stop ufw

comanda sa deschid ganache local:
ganache-cli -h 0.0.0.0 -p 7545 --mnemonic "brand clog two layer thing modify elite youth stand message wink place" --db ./ganache_data


comanda pentru emulator:
ANDROID_EMU_OPENGL_ENGINE=desktop /opt/android-sdk/emulator/emulator -avd DroidPlay -gpu host -feature -Vulkan


comanda pt docker:
sudo systemctl start docker
docker compose up --build


fix pentru time ul linux arch:
sudo systemctl enable --now systemd-timesyncd
sudo timedatectl set-ntp true
sleep 15
timedatectl
