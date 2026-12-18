// One page, one voyage.
// As the visitor scrolls, the little boat in the header sails along its
// horizon line, the header fades from day to night, and the current
// section's link is underlined.
(function () {
    var header = document.querySelector('.site-header');
    var track = document.querySelector('.voyage-track');
    var boat = document.querySelector('.voyage-boat');
    if (!header || !track || !boat) return;

    var DAY = [244, 239, 228];
    var NIGHT = [18, 26, 48];
    var NIGHT_START = [26, 33, 56];
    var root = document.documentElement;
    var ticking = false;

    // Day / night toggle. The first visit follows the device setting
    // (set in <head> before paint); a click is remembered.
    var toggle = document.querySelector('.theme-toggle');
    function labelToggle() {
        if (!toggle) return;
        var night = root.getAttribute('data-theme') === 'night';
        toggle.setAttribute('aria-label', night ? 'Switch to day mode' : 'Switch to night mode');
        toggle.setAttribute('title', night ? 'Day voyage' : 'Night voyage');
    }
    function applyTheme(theme) {
        root.setAttribute('data-theme', theme);
        labelToggle();
        if (window.Sky) Sky.place();
        update();
    }
    function setTheme(theme, remember) {
        if (remember) {
            try { localStorage.setItem('theme', theme); } catch (e) {}
        }
        // Dissolve slowly from one sky to the other where the browser can.
        var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (document.startViewTransition && !still) {
            document.startViewTransition(function () { applyTheme(theme); });
        } else {
            applyTheme(theme);
        }
    }
    if (toggle) {
        toggle.addEventListener('click', function () {
            setTheme(root.getAttribute('data-theme') === 'night' ? 'day' : 'night', true);
        });
    }
    if (window.matchMedia) {
        var mq = window.matchMedia('(prefers-color-scheme: dark)');
        var follow = function (e) {
            var saved = null;
            try { saved = localStorage.getItem('theme'); } catch (err) {}
            if (!saved) setTheme(e.matches ? 'night' : 'day', false);
        };
        if (mq.addEventListener) mq.addEventListener('change', follow);
        else if (mq.addListener) mq.addListener(follow);
    }
    labelToggle();

    function update() {
        ticking = false;
        var el = document.scrollingElement || document.documentElement;
        var max = el.scrollHeight - window.innerHeight;
        var p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;

        // Boat position along the horizon.
        var room = track.clientWidth - boat.getBoundingClientRect().width;
        boat.style.setProperty('--voyage-x', (p * room).toFixed(1) + 'px');

        // Header colour: day until about a third of the way, night by 80%.
        // At night the voyage starts in the dark and only deepens.
        var night = root.getAttribute('data-theme') === 'night';
        var t = Math.min(1, Math.max(0, (p - 0.35) / 0.45));
        var from = night ? NIGHT_START : DAY;
        var c = from.map(function (d, i) { return Math.round(d + (NIGHT[i] - d) * t); });
        header.style.backgroundColor = 'rgba(' + c.join(',') + ',0.94)';
        header.style.color = night || t > 0.55 ? '#EDE6D6' : '#1C1B19';

        markCurrent(p);
    }

    function requestUpdate() {
        if (!ticking) {
            ticking = true;
            requestAnimationFrame(update);
        }
    }

    window.addEventListener('scroll', requestUpdate, { passive: true });
    window.addEventListener('resize', requestUpdate);

    // Underline the link for the section in view.
    var links = Array.prototype.slice.call(document.querySelectorAll('.site-nav a[href^="#"]'));
    var sections = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });

    function markCurrent(p) {
        var line = window.scrollY + window.innerHeight * 0.4;
        var current = -1;
        sections.forEach(function (section, i) {
            if (section && section.offsetTop <= line) current = i;
        });
        if (p > 0.995) current = sections.length - 1;
        links.forEach(function (a, i) { a.classList.toggle('is-current', i === current); });
    }

    update();
})();

// The hero's sky and water.
// - The day sun follows the visitor's clock: low and warm in the morning,
//   high and pale at midday, low and deep red in the evening.
// - At night every moon on the page shows tonight's real phase.
// - The boat rocks around its waterline, wherever the scene crops it.
var Sky = (function () {
    var NS = 'http://www.w3.org/2000/svg';
    var root = document.documentElement;
    var hero = document.querySelector('.hero');
    var sun = document.getElementById('sun');
    var glow = document.querySelector('.hero .orb-glow');
    var glint = document.getElementById('glint');
    var heroMoon = document.getElementById('moon-lit');

    function mix(a, b, t) {
        return a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); });
    }
    function hex(c) {
        return '#' + c.map(function (v) { return v.toString(16).padStart(2, '0'); }).join('');
    }

    var MORNING = [217, 103, 63];   // warm orange-vermilion
    var NOON = [205, 92, 70];       // paler vermilion
    var EVENING = [168, 40, 22];    // deep red

    function sunFor(date) {
        var h = date.getHours() + date.getMinutes() / 60;
        var t = Math.min(1, Math.max(0, (h - 6) / 13));          // 6am .. 7pm
        var arc = Math.sin(Math.PI * t);
        var color = t < 0.5 ? mix(MORNING, NOON, t * 2) : mix(NOON, EVENING, (t - 0.5) * 2);
        return {
            x: 1160 - 340 * t,
            y: 440 - 160 * arc,
            r: 50 - 6 * arc,
            color: hex(color)
        };
    }

    // Fraction of the lunar cycle: 0 new, 0.5 full.
    function moonPhase(date) {
        var SYNODIC = 29.530588853;
        var NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
        var days = (date.getTime() - NEW_MOON) / 86400000;
        var f = (days / SYNODIC) % 1;
        return f < 0 ? f + 1 : f;
    }

    // Path of the lit part of a moon of radius r at (cx, cy).
    function litPath(cx, cy, r, f) {
        var waxing = f < 0.5;
        var rx = Math.abs(Math.cos(2 * Math.PI * f)) * r;
        var gibbous = f > 0.25 && f < 0.75;
        var limb = waxing ? 1 : 0;
        var term = (waxing ? gibbous : !gibbous) ? 1 : 0;
        return 'M' + cx + ' ' + (cy - r) +
            ' A' + r + ' ' + r + ' 0 0 ' + limb + ' ' + cx + ' ' + (cy + r) +
            ' A' + rx.toFixed(2) + ' ' + r + ' 0 0 ' + term + ' ' + cx + ' ' + (cy - r) + ' Z';
    }

    // Give the moons outside the hero (moonrise band, contact sky) a phase too.
    function phaseMoons(f) {
        document.querySelectorAll('circle.moon').forEach(function (c) {
            var lit = c.nextElementSibling;
            if (!lit || !lit.classList.contains('moon-phase')) {
                lit = document.createElementNS(NS, 'path');
                lit.setAttribute('class', 'moon-phase');
                lit.setAttribute('fill', c.getAttribute('fill'));
                c.parentNode.insertBefore(lit, c.nextSibling);
            }
            c.setAttribute('opacity', '0.13');
            lit.setAttribute('d', litPath(+c.getAttribute('cx'), +c.getAttribute('cy'), +c.getAttribute('r'), f));
        });
    }

    function moveGlint(x) {
        if (glint) glint.setAttribute('transform', 'translate(' + (x - 980) + ' 0)');
    }

    // The scene is cropped at the sides on narrow screens ("slice"), which
    // would hide the sun and moon off to the right. Pull them towards the
    // centre just enough to stay in view; wide screens are left untouched.
    function fitX(x, r) {
        if (!hero) return x;
        var w = hero.clientWidth, h = hero.clientHeight;
        var k = Math.max(w / 1280, h / 800);
        var half = w / k / 2;                    // visible half-width, in viewBox units
        var room = half - r - 28;                // keep a little sky beside the orb
        var reach = 1160 + 50 - 640 - 50;        // furthest the sun ever sits from centre
        var s = Math.min(1, Math.max(0, room / reach));
        return 640 + (x - 640) * s;
    }

    function place() {
        if (!sun) return;
        var now = new Date();
        var f = moonPhase(now);
        var lightness = (1 - Math.cos(2 * Math.PI * f)) / 2;     // 0 new .. 1 full
        phaseMoons(f);

        if (root.getAttribute('data-theme') === 'night') {
            var mx = +fitX(980, 46).toFixed(1);
            sun.setAttribute('cx', mx); sun.setAttribute('cy', 330); sun.setAttribute('r', 46);
            sun.style.fill = '';
            glow.setAttribute('cx', mx); glow.setAttribute('cy', 330);
            glow.style.opacity = (0.03 + 0.07 * lightness).toFixed(3);
            if (heroMoon) heroMoon.setAttribute('d', litPath(mx, 330, 46, f));
            if (glint) glint.style.opacity = (0.35 + 0.65 * lightness).toFixed(2);
            moveGlint(mx);
        } else {
            var s = sunFor(now);
            if (fitX(1160, s.r) < 1160) s.y = Math.max(s.y, 330);   // phones: stay below the hero text, like the moon
            s.x = fitX(s.x, s.r);
            sun.setAttribute('cx', s.x.toFixed(1));
            sun.setAttribute('cy', s.y.toFixed(1));
            sun.setAttribute('r', s.r.toFixed(1));
            sun.style.fill = s.color;
            glow.style.opacity = '';
            if (glint) {
                glint.style.opacity = '';
                glint.querySelectorAll('rect').forEach(function (r) { r.style.fill = s.color; });
            }
            moveGlint(s.x);
        }
        if (glint && root.getAttribute('data-theme') === 'night') {
            glint.querySelectorAll('rect').forEach(function (r) { r.style.fill = ''; });
        }
    }

    // Pivot the rocking layers at the hull's waterline. The scene is drawn
    // with "xMidYMax slice", so map the viewBox point to the layer's pixels.
    function pivot() {
        if (!hero) return;
        var w = hero.clientWidth, h = hero.clientHeight;
        var k = Math.max(w / 1280, h / 800);
        var x = w / 2 + (632 - 640) * k;
        var y = h - (800 - 560) * k;
        hero.style.setProperty('--boat-pivot', x.toFixed(1) + 'px ' + y.toFixed(1) + 'px');
    }

    place();
    pivot();
    window.addEventListener('resize', function () { pivot(); place(); });
    setInterval(place, 5 * 60 * 1000);   // the sun keeps moving if the tab stays open
    return { place: place };
})();
