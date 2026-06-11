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
        downloadLink.onclick = (event) => {
            event.preventDefault();
            downloadExperimentArchive(experiment).catch((downloadError) => {
                console.error("ZIP download failed:", downloadError);
            });
        };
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

async function downloadExperimentArchive(experiment) {
    const htmlResponse = await getCachedOrNetworkResponse(experiment.demo);

    if (!htmlResponse || !htmlResponse.ok) {
        throw new Error(`Unable to load ${experiment.demo}`);
    }

    const htmlContent = await htmlResponse.text();
    const zipFileName = experiment.downloadName || getFileName(experiment.download).replace(/\.zip$/i, ".zip");
    const htmlFileName = getFileName(experiment.demo);
    const zipBlob = createSingleFileZip(htmlFileName, htmlContent);
    const objectUrl = URL.createObjectURL(zipBlob);
    const temporaryLink = document.createElement("a");

    temporaryLink.href = objectUrl;
    temporaryLink.download = zipFileName;
    temporaryLink.rel = "noopener";
    document.body.appendChild(temporaryLink);
    temporaryLink.click();
    temporaryLink.remove();
    URL.revokeObjectURL(objectUrl);
}

async function getCachedOrNetworkResponse(path) {
    const cachedResponse = await caches.match(path);

    if (cachedResponse) {
        return cachedResponse;
    }

    return fetch(path);
}

function createSingleFileZip(fileName, content) {
    const textEncoder = new TextEncoder();
    const fileNameBytes = textEncoder.encode(fileName);
    const fileContentBytes = textEncoder.encode(content);
    const crc = crc32(fileContentBytes);
    const [dosTime, dosDate] = getDosDateTime(new Date());
    const localHeader = new ArrayBuffer(30 + fileNameBytes.length);
    const localView = new DataView(localHeader);

    writeUint32(localView, 0, 0x04034b50);
    writeUint16(localView, 4, 20);
    writeUint16(localView, 6, 0);
    writeUint16(localView, 8, 0);
    writeUint16(localView, 10, dosTime);
    writeUint16(localView, 12, dosDate);
    writeUint32(localView, 14, crc);
    writeUint32(localView, 18, fileContentBytes.length);
    writeUint32(localView, 22, fileContentBytes.length);
    writeUint16(localView, 26, fileNameBytes.length);
    writeUint16(localView, 28, 0);
    new Uint8Array(localHeader, 30).set(fileNameBytes);

    const centralHeader = new ArrayBuffer(46 + fileNameBytes.length);
    const centralView = new DataView(centralHeader);

    writeUint32(centralView, 0, 0x02014b50);
    writeUint16(centralView, 4, 20);
    writeUint16(centralView, 6, 20);
    writeUint16(centralView, 8, 0);
    writeUint16(centralView, 10, 0);
    writeUint16(centralView, 12, dosTime);
    writeUint16(centralView, 14, dosDate);
    writeUint32(centralView, 16, crc);
    writeUint32(centralView, 20, fileContentBytes.length);
    writeUint32(centralView, 24, fileContentBytes.length);
    writeUint16(centralView, 28, fileNameBytes.length);
    writeUint16(centralView, 30, 0);
    writeUint16(centralView, 32, 0);
    writeUint16(centralView, 34, 0);
    writeUint16(centralView, 36, 0);
    writeUint32(centralView, 38, 0);
    writeUint32(centralView, 42, 0);
    new Uint8Array(centralHeader, 46).set(fileNameBytes);

    const localBytes = new Uint8Array(localHeader);
    const centralBytes = new Uint8Array(centralHeader);
    const endRecord = new ArrayBuffer(22);
    const endView = new DataView(endRecord);
    const centralOffset = localBytes.length + fileContentBytes.length;

    writeUint32(endView, 0, 0x06054b50);
    writeUint16(endView, 4, 0);
    writeUint16(endView, 6, 0);
    writeUint16(endView, 8, 1);
    writeUint16(endView, 10, 1);
    writeUint32(endView, 12, centralBytes.length);
    writeUint32(endView, 16, centralOffset);
    writeUint16(endView, 20, 0);

    return new Blob([localBytes, fileContentBytes, centralBytes, new Uint8Array(endRecord)], {
        type: "application/zip"
    });
}

function getDosDateTime(date) {
    const year = Math.max(1980, date.getFullYear());
    const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
    const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();

    return [dosTime, dosDate];
}

function crc32(bytes) {
    let crc = 0xffffffff;

    for (const byte of bytes) {
        crc ^= byte;

        for (let bitIndex = 0; bitIndex < 8; bitIndex += 1) {
            const bitMask = -(crc & 1);
            crc = (crc >>> 1) ^ (0xedb88320 & bitMask);
        }
    }

    return (crc ^ 0xffffffff) >>> 0;
}

function writeUint16(view, offset, value) {
    view.setUint16(offset, value, true);
}

function writeUint32(view, offset, value) {
    view.setUint32(offset, value, true);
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
