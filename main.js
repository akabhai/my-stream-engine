document.addEventListener('DOMContentLoaded', () => {

    // --- CONFIGURATION ---
    const CONFIG = {
        // ✅ NEW: Add one or more Blogger URLs to this array.
        bloggerUrls: [
            "https://aapkacartoon.blogspot.com/", // <-- IMPORTANT: REPLACE
            "https://indiandubteam.blogspot.com/",
            "https://indiananimehindi.blogspot.com/"// <-- ADD MORE AS NEEDED
        ],
        postsPerPage: 12,
        cacheDuration: 24 * 60 * 60 * 1000, // 24 hours
        defaultLang: "English",
        siteName: "StreamVerse"
    };

    // --- DOM ELEMENTS ---
    const elements = {
        loader: document.getElementById('loader'),
        videoGrid: document.getElementById('video-grid'),
        searchInput: document.getElementById('search-input'),
        langFilter: document.getElementById('language-filter'),
        loadMoreBtn: document.getElementById('load-more-btn'),
        modal: document.getElementById('video-modal'),
        closeModalBtn: document.getElementById('close-modal-btn'),
        modalPlayer: document.getElementById('modal-player-container'),
        modalTitle: document.getElementById('modal-title'),
        modalDescription: document.getElementById('modal-description'),
        relatedVideosGrid: document.getElementById('related-videos-grid'),
        jsonLdScript: document.getElementById('json-ld-schema'),
    };

    // --- APPLICATION STATE ---
    let appState = {
        posts: [],
        allLabels: new Set(),
        pageNumber: 1, // ✅ CHANGED: Use page number for multi-blog pagination
        currentQuery: '',
        currentLang: '',
        totalResults: 0,
        isLoading: false,
    };

    // --- UTILITY FUNCTIONS ---

    const sanitizeHTML = (str) => {
        const temp = document.createElement('div');
        temp.textContent = str;
        return temp.innerHTML;
    };
    
    const parseVideoEntry = (entry) => {
        if (!entry.content || !entry.content.$t) return null;
        
        const content = entry.content.$t;
        const iframeMatch = content.match(/<iframe.*?src=["'](.*?)["']/);
        const descDelimiter = '<!--/desc-->';
        const description = content.includes(descDelimiter) ? content.split(descDelimiter)[1] : '';

        let thumbnailUrl = entry.media$thumbnail ? entry.media$thumbnail.url : null;
        if (!thumbnailUrl && iframeMatch && iframeMatch[1].includes('youtube.com/embed/')) {
            const videoId = iframeMatch[1].split('/embed/')[1].split('?')[0];
            thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        }
        
        const labels = entry.category ? entry.category.map(cat => cat.term) : [];
        labels.forEach(label => appState.allLabels.add(label));

        return {
            id: entry.id.$t.split('.post-')[1],
            title: entry.title.$t,
            published: new Date(entry.published.$t), // Keep as Date object for sorting
            iframeUrl: iframeMatch ? iframeMatch[1] : null,
            description: description,
            thumbnail: thumbnailUrl || 'placeholder.jpg',
            labels: labels,
        };
    };
    
    // --- API & DATA HANDLING ---

    /**
     * ✅ RE-ARCHITECTED: Fetches video data from MULTIPLE Blogger JSON APIs concurrently.
     */
    const fetchVideos = async () => {
        if (appState.isLoading) return;
        appState.isLoading = true;
        elements.loader.style.display = 'block';
        elements.loadMoreBtn.disabled = true;

        const startIndex = (appState.pageNumber - 1) * CONFIG.postsPerPage + 1;
        const langQuery = appState.currentLang ? `/-/${appState.currentLang}` : '';
        const searchQuery = appState.currentQuery ? `?q=${encodeURIComponent(appState.currentQuery)}` : '';

        // Create an array of fetch promises, one for each blog URL
        const fetchPromises = CONFIG.bloggerUrls.map(blogUrl => {
            const apiUrl = `https://${blogUrl}/feeds/posts/default${langQuery}${searchQuery}?alt=json&start-index=${startIndex}&max-results=${CONFIG.postsPerPage}`;
            // Simple cache check (can be improved, but good for now)
            // A true multi-blog cache would be more complex; skipping for simplicity.
            return fetch(apiUrl).then(res => {
                if (!res.ok) throw new Error(`HTTP error for ${blogUrl}! status: ${res.status}`);
                return res.json();
            });
        });

        try {
            // Wait for all fetch requests to complete
            const results = await Promise.all(fetchPromises);
            processFeeds(results); // Process the array of results
        } catch (error) {
            console.error("Failed to fetch videos from one or more blogs:", error);
            elements.videoGrid.innerHTML = '<p>Error loading videos. Please try again later.</p>';
        } finally {
            appState.isLoading = false;
        }
    };
    
    /**
     * ✅ NEW: Processes an array of fetched JSON feeds, merges, sorts, and updates the UI.
     * @param {Array<object>} feedDataArray - An array of JSON data objects from the Blogger APIs.
     */
    const processFeeds = (feedDataArray) => {
        elements.loader.style.display = 'none';

        let allEntries = [];
        let totalResultsFromAllBlogs = 0;

        // Aggregate entries and total results from all feeds
        feedDataArray.forEach(data => {
            if (data.feed && data.feed.entry) {
                allEntries.push(...data.feed.entry);
                totalResultsFromAllBlogs += parseInt(data.feed.openSearch$totalResults.$t, 10);
            }
        });

        // ✅ CRITICAL: Sort all combined entries by publication date, newest first.
        allEntries.sort((a, b) => new Date(b.published.$t) - new Date(a.published.$t));
        
        appState.totalResults = totalResultsFromAllBlogs;

        if (allEntries.length === 0) {
            if (appState.pageNumber === 1) {
                elements.videoGrid.innerHTML = '<p>No videos found.</p>';
            }
            elements.loadMoreBtn.style.display = 'none';
            return;
        }

        const newPosts = allEntries.map(parseVideoEntry).filter(p => p && p.iframeUrl);
        
        // Convert date back to string for consistency if needed later
        newPosts.forEach(p => p.published = p.published.toISOString());
        
        if (appState.pageNumber === 1) {
            appState.posts = newPosts;
        } else {
            // Append and remove duplicates that might arise from pagination logic
            const existingIds = new Set(appState.posts.map(p => p.id));
            const uniqueNewPosts = newPosts.filter(p => !existingIds.has(p.id));
            appState.posts = [...appState.posts, ...uniqueNewPosts];
        }
        
        renderVideoGrid(newPosts, appState.pageNumber > 1);
        updatePagination();
        updateLanguageFilter();
    };

    // --- UI RENDERING (No changes needed in this section) ---

    const renderVideoGrid = (videos, append = false) => {
        const html = videos.map(video => `
            <div class="video-card" data-video-id="${video.id}">
                <img src="${video.thumbnail}" alt="${sanitizeHTML(video.title)}" loading="lazy">
                <h3 class="video-card-title">${sanitizeHTML(video.title)}</h3>
            </div>
        `).join('');

        if (append && appState.pageNumber > 1) {
            elements.videoGrid.insertAdjacentHTML('beforeend', html);
        } else {
            elements.videoGrid.innerHTML = html;
        }
    };
    
    const updatePagination = () => {
        const loadedCount = appState.posts.length;
        if (loadedCount < appState.totalResults) {
            elements.loadMoreBtn.style.display = 'block';
            elements.loadMoreBtn.disabled = false;
        } else {
            elements.loadMoreBtn.style.display = 'none';
        }
    };
    
    const updateLanguageFilter = () => {
        if (elements.langFilter.options.length > 1) return;
        const sortedLabels = Array.from(appState.allLabels).sort();
        sortedLabels.forEach(label => {
            const option = document.createElement('option');
            option.value = label;
            option.textContent = label;
            if (label === CONFIG.defaultLang) {
                option.selected = true;
            }
            elements.langFilter.appendChild(option);
        });
    };

    // --- MODAL & SEO (No changes needed in this section) ---

    const openModal = (videoId) => {
        const video = appState.posts.find(p => p.id === videoId);
        if (!video) return;

        elements.modalPlayer.innerHTML = `<iframe src="${video.iframeUrl}" frameborder="0" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
        elements.modalTitle.textContent = video.title;
        elements.modalDescription.innerHTML = video.description;
        
        updateMetaTags(video);
        generateSchema(video);
        renderRelatedVideos(video);
        
        elements.modal.classList.add('visible');
        document.body.style.overflow = 'hidden';
        window.location.hash = `video/${video.id}`;
    };

    const closeModal = () => {
        elements.modal.classList.remove('visible');
        document.body.style.overflow = '';
        elements.modalPlayer.innerHTML = '';
        history.pushState("", document.title, window.location.pathname + window.location.search);
        resetMetaTags();
    };
    
    const updateMetaTags = (video) => {
        document.title = `${video.title} - ${CONFIG.siteName}`;
        // ... (rest of the function is identical)
    };
    
    const resetMetaTags = () => {
        document.title = `${CONFIG.siteName} - Your Free Streaming Engine`;
        // ... (rest of the function is identical)
    };

    const generateSchema = (video) => {
        const schema = {
            "@context": "https://schema.org",
            "@type": "VideoObject",
            "name": video.title,
            "description": video.description.replace(/<[^>]*>/g, ''),
            "thumbnailUrl": video.thumbnail,
            "uploadDate": video.published,
            "embedUrl": video.iframeUrl,
            "publisher": {
                "@type": "Organization",
                "name": CONFIG.siteName,
                "logo": { "@type": "ImageObject", "url": "https://yourusername.github.io/your-repo/logo.png" }
            }
        };
        elements.jsonLdScript.textContent = JSON.stringify(schema);
    };

    const renderRelatedVideos = (currentVideo) => {
        // ... (function is identical)
        const related = appState.posts.filter(p => 
            p.id !== currentVideo.id &&
            p.labels.some(label => currentVideo.labels.includes(label) && !['English', 'Spanish'].includes(label))
        ).slice(0, 4);

        if(related.length > 0) {
            const html = related.map(video => `...`).join('');
            elements.relatedVideosGrid.innerHTML = html;
        } else {
            elements.relatedVideosGrid.innerHTML = '<p>No related videos found.</p>';
        }
    };

    // --- EVENT HANDLERS ---
    
    const handleSearch = (e) => {
        clearTimeout(appState.searchTimeout);
        appState.searchTimeout = setTimeout(() => {
            appState.currentQuery = e.target.value.trim();
            appState.pageNumber = 1; // Reset for new search
            fetchVideos();
        }, 500);
    };
    
    const handleFilter = (e) => {
        appState.currentLang = e.target.value;
        appState.pageNumber = 1; // Reset for new filter
        fetchVideos();
    };

    const handleLoadMore = () => {
        appState.pageNumber++; // ✅ CHANGED: Simply increment the page number
        fetchVideos();
    };
    
    const handleGridClick = (e) => {
        const card = e.target.closest('.video-card');
        if (card) {
            openModal(card.dataset.videoId);
        }
    };
    
    // --- INITIALIZATION ---
    const init = () => {
        // Check if any blog URLs are configured
        if (!CONFIG.bloggerUrls || CONFIG.bloggerUrls.length === 0 || CONFIG.bloggerUrls[0].includes("YOUR_")) {
            elements.videoGrid.innerHTML = `<p style="text-align: center; padding: 2rem; background: var(--surface-color); border-radius: 8px;">
                Configuration needed. Please edit <strong>main.js</strong> and add your Blogger URLs to the <code>CONFIG.bloggerUrls</code> array.
            </p>`;
            elements.loader.style.display = 'none';
            return;
        }
    
        elements.searchInput.addEventListener('input', handleSearch);
        elements.langFilter.addEventListener('change', handleFilter);
        elements.loadMoreBtn.addEventListener('click', handleLoadMore);
        elements.videoGrid.addEventListener('click', handleGridClick);
        elements.relatedVideosGrid.addEventListener('click', handleGridClick);
        elements.closeModalBtn.addEventListener('click', closeModal);
        elements.modal.addEventListener('click', (e) => { if (e.target === elements.modal) closeModal(); });

        if(window.location.hash.startsWith('#video/')) {
            const videoId = window.location.hash.split('/')[1];
            fetchVideos().then(() => openModal(videoId));
        } else {
            fetchVideos();
        }
    };

    init();
});
