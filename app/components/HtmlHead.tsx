import { isDesktop } from "@/utils/desktop";
import { useEffect } from "react";
import Head from 'expo-router/head';
import { Platform } from 'react-native';

type Props = {
    manifest?: string;

    type?: string;
    site_name?: string;
    title?: string;
    description?: string;
    icon?: string;
    image?: string;
    imageAlt?: string;
    locales?: string[];

    // Article Props
    publishedTime?: string;
    modifiedTime?: string;
    authors?: string[];
    section?: string;
    tags?: string[];

    // Profile Props
    firstName?: string;
    lastName?: string;
    username?: string;
};

export default function HtmlHead({
    manifest,

    type = "website",
    site_name,
    title,
    description,
    icon,
    image,
    imageAlt,
    locales = [],

    // Article Props
    publishedTime,
    modifiedTime,
    authors,
    section,
    tags,

    // Profile Props
    firstName,
    lastName,
    username,
}: Props) {
    useEffect(() => {
        if (Platform.OS === "web" && !__DEV__ && !isDesktop && typeof navigator !== "undefined" && "serviceWorker" in navigator) {
            void navigator.serviceWorker.register("/service-worker.js").catch(() => {});
        }
    }, []);

    if (Platform.OS !== "web" || isDesktop) return null;

    return (
        <Head>
            {manifest !== undefined && <link rel="manifest" href={manifest} />}

            <meta property="og:type" content={type} />
            {title && <title>{title}</title>}
            {description && <meta name="description" content={description} />}
            {icon && (
                <>
                    <link rel="icon" href={icon} />
                    <link rel="apple-touch-icon" href="/icons/school-apple-touch.png" />
                    <link rel="shortcut icon" href={icon} />
                </>
            )}

            {/* Open Graph */}
            {title && <meta property="og:title" content={title} />}
            {description && <meta property="og:description" content={description} />}
            {image && <meta property="og:image" content={image} />}
            {imageAlt && <meta property="og:image:alt" content={imageAlt} />}

            {site_name && <meta property="og:site_name" content={site_name} />}

            {locales.map((locale, i) => (
                <meta key={i} property={i === 0 ? "og:locale" : "og:locale:alternate"} content={locale} />
            ))}

            {/* Twitter */}
            <meta name="twitter:card" content="summary_large_image" />

            {/* If type is article */}
            {type === "article" && (
                <>
                    {publishedTime && <meta property="article:published_time" content={publishedTime} />}
                    {modifiedTime && <meta property="article:modified_time" content={modifiedTime} />}
                    {authors && authors.map((author, i) => (
                        <meta key={i} property="article:author" content={author} />
                    ))}
                    {section && <meta property="article:section" content={section} />}
                    {tags && tags.map((tag, i) => (
                        <meta key={i} property="article:tag" content={tag} />
                    ))}
                </>
            )}

            {/* If type is profile */}
            {type === "profile" && (
                <>
                    {firstName && <meta property="profile:first_name" content={firstName} />}
                    {lastName && <meta property="profile:last_name" content={lastName} />}
                    {username && <meta property="profile:username" content={username} />}
                </>
            )}
        </Head>
    );
}