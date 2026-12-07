// Load before the renderer bundle so the first page frame uses the saved theme.
{
	let preference = "system";
	try {
		preference = window.localStorage.getItem("anishelf:theme");
	} catch (error) {
		console.warn("desktop.theme_preference_read_failed", { error });
	}

	const dark =
		preference === "dark" ||
		(preference !== "light" &&
			window.matchMedia("(prefers-color-scheme: dark)").matches);
	document.documentElement.classList.toggle("dark", dark);
	document.documentElement.style.colorScheme = dark ? "dark" : "light";

	try {
		const savedLanguage = window.localStorage.getItem("anishelf:language");
		const preferredLanguage = navigator.languages.find((language) =>
			/^(en|zh)(-|$)/i.test(language),
		);
		const chinese =
			savedLanguage === "zh-CN" ||
			(savedLanguage !== "en" && /^zh(-|$)/i.test(preferredLanguage ?? ""));
		document.documentElement.lang = chinese ? "zh-CN" : "en";
	} catch (error) {
		console.warn("desktop.language_preference_read_failed", { error });
	}
}
