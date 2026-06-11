const state = {
    experiments: [],
    activeTag: "all",
    searchText: ""
};

const elements = {
    searchInput: document.getElementById("searchInput"),
    tagFilters: document.getElementById("tagFilters"),
    experimentsGrid: document.getElementById("experimentsGrid"),
    resultsCount: document.getElementById("resultsCount"),
    emptyState: document.getElementById("emptyState"),
    cardTemplate: document.getElementById("experimentCardTemplate")
};

document.addEventListener("DOMContentLoaded", initializeApp);

async function initializeApp() {
    registerServiceWorker();

    try {
        state.experiments = await loadExperiments();
        buildTagFilters(state.experiments);
        bindEvents();
        renderExperiments();
    } catch (error) {
        elements.resultsCount.textContent = "Experiments could not be loaded.";
        elements.emptyState.hidden = false;
        elements.emptyState.textContent = "Open the app online once so the data can be cached for offline use.";
        console.error(error);
    }
}

async function loadExperiments() {
    try {
        const response = await fetch("data/experiments.json", { cache: "no-store" });

        if (response.ok) {
            return response.json();
        }
    } catch (error) {
        console.warn("Network load for experiments failed, trying cache.");
    }

    const cachedResponse = await caches.match("data/experiments.json");

    if (cachedResponse) {
        return cachedResponse.json();
    }

    throw new Error("Could not load experiments data.");
}

function bindEvents() {
    elements.searchInput.addEventListener("input", (event) => {
        state.searchText = event.target.value.trim().toLowerCase();
        renderExperiments();
    });

    elements.tagFilters.addEventListener("click", (event) => {
        const button = event.target.closest("[data-tag]");

        if (!button) {
            return;
        }

        state.activeTag = button.dataset.tag;

        Array.from(elements.tagFilters.children).forEach((chip) => {
            chip.classList.toggle("is-active", chip.dataset.tag === state.activeTag);
        });

        renderExperiments();
    });
}

function buildTagFilters(experiments) {
    const uniqueTags = new Set(["all"]);

    experiments.forEach((experiment) => {
        experiment.tags.forEach((tag) => uniqueTags.add(tag));
    });

    elements.tagFilters.innerHTML = "";

    uniqueTags.forEach((tag) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "filter-chip";
        button.dataset.tag = tag;
        button.textContent = formatTagLabel(tag);

        if (tag === state.activeTag) {
            button.classList.add("is-active");
        }

        elements.tagFilters.appendChild(button);
    });
}

function renderExperiments() {
    const filteredExperiments = state.experiments.filter((experiment) => {
        const matchesTag = state.activeTag === "all" || experiment.tags.includes(state.activeTag);
        const matchesSearch = [experiment.title, experiment.description, experiment.tags.join(" ")]
            .join(" ")
            .toLowerCase()
            .includes(state.searchText);

        return matchesTag && matchesSearch;
    });

    elements.experimentsGrid.innerHTML = "";
    elements.resultsCount.textContent = `${filteredExperiments.length} experiment${filteredExperiments.length === 1 ? "" : "s"} found`;
    elements.emptyState.hidden = filteredExperiments.length !== 0;

    filteredExperiments.forEach((experiment) => {
        const fragment = elements.cardTemplate.content.cloneNode(true);
        const image = fragment.querySelector(".card__image");
        const title = fragment.querySelector(".card__title");
        const description = fragment.querySelector(".card__description");
        const tags = fragment.querySelector(".card__tags");
        const openLink = fragment.querySelector(".card__open");
        const downloadLink = fragment.querySelector(".card__download");

        image.src = experiment.thumbnail;
        image.alt = `${experiment.title} preview`;
        image.loading = "lazy";
        image.decoding = "async";
        title.textContent = experiment.title;
        description.textContent = experiment.description;
        openLink.href = experiment.demo;
        openLink.rel = "noopener";
        downloadLink.href = experiment.download;
        downloadLink.setAttribute("download", experiment.downloadName || getFileName(experiment.download));

        experiment.tags.forEach((tag) => {
            const badge = document.createElement("span");
            badge.className = "tag";
            badge.textContent = formatTagLabel(tag);
            tags.appendChild(badge);
        });

        elements.experimentsGrid.appendChild(fragment);
    });
}

function formatTagLabel(tag) {
    return tag
        .split("-")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
}

function getFileName(path) {
    return path.split("/").pop() || "download.zip";
}

function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
        return;
    }

    window.addEventListener("load", () => {
        navigator.serviceWorker.register("service-worker.js").catch((error) => {
            console.error("Service worker registration failed:", error);
        });
    });
}
