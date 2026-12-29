/** next/image loader: Unsplash and Cloudinary resize on request; any other image is used as it is. */
export default function imageLoader({ src, width, quality }: { src: string; width: number; quality?: number }): string {
    if (src.startsWith('https://images.unsplash.com/')) {
        const url = new URL(src);
        const [w, h] = [Number(url.searchParams.get('w')), Number(url.searchParams.get('h'))];
        if (w && h) url.searchParams.set('h', String(Math.round((h / w) * width)));
        url.searchParams.set('w', String(width));
        url.searchParams.set('q', String(quality ?? 75));
        url.searchParams.set('auto', 'format');
        return url.href;
    }
    if (/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(src)) {
        return src.replace('/image/upload/', `/image/upload/f_auto,q_auto,c_limit,w_${width}/`);
    }
    return src;
}
