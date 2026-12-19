const result = location.search;
history.replaceState(null, "", location.pathname);
const input = document.querySelector("input");
const button = document.querySelector("button");
const params = new URLSearchParams(result);
if (params.has("state") && (params.has("code") || params.has("error"))) {
	if (location.hostname !== "qw0er.github.io" && "BroadcastChannel" in window) {
		const channel = new BroadcastChannel("anishelf-mal");
		channel.postMessage(result);
		channel.close();
	}
	if (params.has("code")) {
		input.value = result;
		button.onclick = async () => {
			input.select();
			try {
				await navigator.clipboard.writeText(result);
				button.textContent = "Copied";
			} catch {
				input.type = "text";
				input.select();
				button.textContent = "Copy the selected text";
			}
		};
	} else {
		document.querySelector("#message").textContent =
			"Authorization declined. Return to Anishelf to try again.";
	}
}
button.disabled = !input.value;
