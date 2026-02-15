module.exports = {
    content: [
        "./App.{js,jsx,ts,tsx}",
        "./components/**/*.{js,jsx,ts,tsx}",
        "./Screens/**/*.{js,jsx,ts,tsx}"
    ],
    theme: {
        extend: {
            colors: {
                primary: '#C8E62E',
                background: '#0F1B2D',
                card: '#1A2942',
                text: '#FFFFFF',
                subtext: '#8A95A7',
            },
        },
    },
    plugins: [],
}