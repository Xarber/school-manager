import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/constants/useThemes";
import { useLanguage } from "@/constants/LanguageContext";
import i18n from "@/constants/i18n";
import { altDirect, altSource, obtainium, Published, repository } from "@/data/distribution";
import { Catalog, releaseCatalog } from "@/data/releaseCatalog";
import { sampleFeatures } from "@/data/samples";
import ScreenshotFrame from "./ScreenshotFrame";
import PwaInstallPrompt, { OfflineNotice } from "./PwaInstallPrompt";
import "./landing.css";

const t = (id: string) => i18n.t("introduction.landing." + id);
const outside = { target: "_blank", rel: "noopener noreferrer" };

function Preview() {
    const [index, setIndex] = useState(0);
    const feature = sampleFeatures[index];
    const change = (by: number) => setIndex(current => (current + by + sampleFeatures.length) % sampleFeatures.length);

    return (
        <figure aria-label={t("preview")}>
            <div className="sm-paper">
                <div className="sm-capture" key={feature}>
                    <ScreenshotFrame feature={feature} />
                </div>
            </div>
            <figcaption>
                <button onClick={() => change(-1)} aria-label={t("previous")}><Ionicons aria-hidden color="currentColor" name="chevron-back" size={21} /></button>
                <span aria-live="polite" aria-atomic="true">
                    {i18n.t("samples." + feature)}
                    <small>{index + 1} / {sampleFeatures.length}</small>
                </span>
                <button onClick={() => change(1)} aria-label={t("next")}><Ionicons aria-hidden color="currentColor" name="chevron-forward" size={21} /></button>
            </figcaption>
        </figure>
    );
}

function Packages({ build }: { build: Published }) {
    return (
        <div className="sm-packages">
            {build.downloads.map(file => {
                const apple = file.platform === "ios";
                const minimum = build.manifest?.ios.minimum || "16.4";
                return (
                    <article key={file.platform}>
                        <h3>
                            <Ionicons aria-hidden color="currentColor" name={apple ? "logo-apple" : "logo-android"} size={24} />
                            {apple ? "iPhone & iPad" : "Android"}
                            <span className="sm-format">{apple ? t("ipa") : "APK"}</span>
                        </h3>
                        <p>
                            {apple && i18n.t("introduction.landing.sign", { minimum })}
                            {!apple && (file.debug ? t("debug") : t("universal"))}
                            {!apple && !file.debug && <> <strong>{t("olderAndroid")}</strong></>}
                        </p>
                        <a className="sm-download" href={file.url}>
                            <Ionicons aria-hidden color="currentColor" name="download-outline" size={18} />
                            {t("download")} v{build.version}
                            <small>{(file.size / 1e6).toLocaleString(i18n.locale, { maximumFractionDigits: 1 })} MB</small>
                        </a>
                        {build.channel === "stable" && (
                            <div className="sm-badges">
                                {apple ? (
                                    <>
                                        <a href={altDirect} {...outside}>
                                            <img src="/images/altdirect.png" width={168} alt={t("alt")} />
                                        </a>
                                        <a href={altSource} {...outside}>AltSource JSON</a>
                                    </>
                                ) : (
                                    <>
                                        <a href={obtainium}>
                                            <img src="/images/obtainium.png" width={192} alt={t("obtainium")} />
                                        </a>
                                        <a href={build.page} {...outside}>{t("releases")}</a>
                                    </>
                                )}
                            </div>
                        )}
                    </article>
                );
            })}
        </div>
    );
}

function Downloads() {
    const [catalog, setCatalog] = useState<Catalog | null>();
    useEffect(() => {
        let active = true;
        const load = () => {
            if (document.visibilityState === "hidden") return;
            releaseCatalog().then(result => { if (active) setCatalog(result); })
                .catch(() => { if (active) setCatalog(null); });
        };
        load();
        window.addEventListener("online", load);
        document.addEventListener("visibilitychange", load);
        return () => {
            active = false;
            window.removeEventListener("online", load);
            document.removeEventListener("visibilitychange", load);
        };
    }, []);
    const stable = catalog?.releases.find(entry => entry.channel === "stable");
    const beta = catalog?.releases.find(entry => entry.channel === "beta");

    return (
        <>
            <h2>{t("downloads")}</h2>
            <PwaInstallPrompt />
            <div role="status">
                {catalog === undefined && t("loading")}
                {catalog === null && t("unavailable")}
                {catalog?.stale && t("stale")}
                {catalog && !stable && !catalog.stale && t("unpublished")}
            </div>
            {stable && <Packages build={stable} />}
            {beta && (
                <details>
                    <summary>Beta · v{beta.version}</summary>
                    <Packages build={beta} />
                </details>
            )}
            <a href={repository + "/releases"} {...outside}>{t("allReleases")} ↗</a>
        </>
    );
}

export default function WebLanding({ open }: { open: () => void }) {
    const theme = useTheme();
    const downloads = useRef<HTMLElement>(null);
    useLanguage();
    const showDownloads = () => {
        downloads.current?.focus({ preventScroll: true });
        downloads.current?.scrollIntoView({ block: "start" });
    };

    return (
        <div className={"sm-landing sm-" + theme.type} lang={i18n.locale}>
            <div className="sm-content">
                <header>
                    <div className="sm-brand">
                        <img src="/icons/school.svg" alt="" width={42} height={42} />
                        School Manager
                    </div>
                    <nav>
                        <button onClick={showDownloads}>{t("install")}</button>
                        <a href={repository} {...outside} aria-label="GitHub">
                            <Ionicons aria-hidden color="currentColor" name="logo-github" size={22} /><span>GitHub</span>
                        </a>
                    </nav>
                </header>
                <main>
                    <div className="sm-hero">
                        <div className="sm-copy">
                            <h1>{t("title")} <em>{t("accent")}</em></h1>
                            <p>{t("description")}</p>
                            <div className="sm-actions">
                                <button className="sm-open" onClick={open}>
                                    {t("open")} <Ionicons aria-hidden color="currentColor" name="arrow-forward" size={21} />
                                </button>
                                <button onClick={() => router.push("/sample-class")}>
                                    <Ionicons aria-hidden color="currentColor" name="play-circle-outline" size={22} />
                                    {i18n.t("sampleClass.try")}
                                </button>
                            </div>
                            <OfflineNotice landing />
                        </div>
                        <Preview />
                    </div>
                    <section className="sm-features" aria-label={t("features")}>
                        {(["offline", "calendar", "shared"] as const).map((id, index) => (
                            <article key={id}>
                                <Ionicons aria-hidden color="currentColor" name={(["book-outline", "calendar-outline", "people-outline"] as const)[index]} size={26} />
                                <h2>{i18n.t("introduction." + id + ".title")}</h2>
                                <p>{i18n.t("introduction." + id + ".description")}</p>
                            </article>
                        ))}
                    </section>
                    <section ref={downloads} className="sm-installs" tabIndex={-1}>
                        <Downloads />
                    </section>
                </main>
                <footer>
                    <p><Ionicons aria-hidden color="currentColor" name="shield-checkmark-outline" size={18} /> {t("privacy")}</p>
                    <a href={repository + "#readme"} {...outside}>{t("guide")}</a>
                    <a href={repository + "/blob/master/LICENSE"} {...outside}>AGPL-3.0</a>
                </footer>
            </div>
        </div>
    );
}
