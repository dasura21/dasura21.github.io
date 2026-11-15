// Preserve shared portfolio section links while making the world the homepage.
const destination = new URL(location.hash ? './portfolio.html' : './2047/', location.href);
destination.search = location.search;
destination.hash = location.hash;
location.replace(destination.href);
