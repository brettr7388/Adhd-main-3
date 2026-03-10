const loginBtn = document.getElementById('login-btn');
const statusDiv = document.getElementById('status');
// Using Set for O(1) lookup, though array.includes is fine for small list
const allowedOrigins = new Set([
    "http://localhost:5046",
    "https://gateway.delightfulhill-32f3d4b4.eastus.azurecontainerapps.io"
]);

// Listen for the OAuth result message from the popup
window.addEventListener("message", async (event) => {
    console.log("Login Page received message:", event);
    console.log("Origin:", event.origin);
    console.log("Data:", event.data);

    // Security check: ensure message is from allowed origin
    if (!allowedOrigins.has(event.origin)) {
        console.warn("Ignored message from disallowed origin:", event.origin);
        return;
    }

    if (event.data?.type === "oauth_result" && (event.data.accessToken || event.data.token)) {
        console.log("OAuth success!", event.data);

        const token = event.data.accessToken || event.data.token;

        try {
            await chrome.storage.sync.set({
                accessToken: token,
                refreshToken: event.data.refreshToken,
                accessTokenExpiresIn: event.data.accessTokenExpiresIn,
                refreshTokenExpiresIn: event.data.refreshTokenExpiresIn,
                issueTimeInUnix: event.data.issueTimeInUnix,
                loginTimestamp: Date.now()
            });

            statusDiv.textContent = "Login successful! Loading extension...";
            statusDiv.className = "success";
            loginBtn.style.display = "none";

            // Notify background/content scripts that login occurred so the
            // panel iframe can swap from login.html to extension.html
            chrome.runtime.sendMessage({ action: 'loginSuccess' });

            // If opened as a standalone tab (not inside the panel iframe),
            // redirect to extension page after a short delay
            if (window === window.top) {
                setTimeout(() => {
                    window.location.href = chrome.runtime.getURL('extension/extension.html');
                }, 800);
            }

        } catch (e) {
            console.error("Storage error:", e);
            statusDiv.textContent = "Error saving login state.";
            statusDiv.className = "error";
        }
    }
});

if (loginBtn) {
    loginBtn.addEventListener("click", async () => {
        try {
            loginBtn.disabled = true;
            statusDiv.textContent = "Connecting to Gateway...";
            statusDiv.className = "";

            // Get the auth URL from the gateway
            const resp = await fetch("https://gateway.delightfulhill-32f3d4b4.eastus.azurecontainerapps.io/login", {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                }
            });

            if (!resp.ok) {
                throw new Error(`Request failed: ${resp.status}`);
            }

            const data = await resp.json();
            const authUrl = data.url;

            console.log("Opening auth URL:", authUrl);

            // Open the popup window
            // This popup will eventually redirect to our success page which posts back to us
            const width = 600;
            const height = 700;
            const left = (window.screen.width - width) / 2;
            const top = (window.screen.height - height) / 2;

            window.open(
                authUrl,
                "CanvasLogin",
                `width=${width},height=${height},top=${top},left=${left}`
            );

            statusDiv.textContent = "Waiting for login to complete...";

        } catch (error) {
            console.error("Login init error:", error);
            statusDiv.textContent = "Failed to start login. Check console.";
            statusDiv.className = "error";
            loginBtn.disabled = false;
        }
    });
}
