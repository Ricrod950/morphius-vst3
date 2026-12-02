#include "PluginEditor.h"
#include <array>
#include <cstring>

namespace
{
constexpr std::array<const char*, 12> kParamIds {
    "monoLegato", "portamento", "mode", "bendRange",
    "pitchWheel", "modWheel", "cutoff", "resonance",
    "subDrive", "release", "outputGain", "presetIndex"
};

juce::String getMimeTypeForPath (const juce::String& path)
{
    const auto lower = path.toLowerCase();
    if (lower.endsWith (".html") || lower.endsWith (".htm")) return "text/html";
    if (lower.endsWith (".js") || lower.endsWith (".mjs"))   return "application/javascript";
    if (lower.endsWith (".css"))  return "text/css";
    if (lower.endsWith (".png"))  return "image/png";
    if (lower.endsWith (".jpg") || lower.endsWith (".jpeg")) return "image/jpeg";
    if (lower.endsWith (".svg"))  return "image/svg+xml";
    if (lower.endsWith (".glb"))  return "model/gltf-binary";
    if (lower.endsWith (".json")) return "application/json";
    return "application/octet-stream";
}
} // namespace

MorphiusAudioProcessorEditor::MorphiusAudioProcessorEditor (MorphiusAudioProcessor& p)
    : AudioProcessorEditor (&p),
      audioProcessor (p),
      uiRootDir (resolveUiDirectory())
{
    for (const auto* id : kParamIds)
        audioProcessor.apvts.addParameterListener (id, this);

    const auto userDataDir = juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory)
                                 .getChildFile ("Morphius")
                                 .getChildFile ("WebView2");
    userDataDir.createDirectory();

    auto options = juce::WebBrowserComponent::Options{}
        .withBackend (juce::WebBrowserComponent::Options::Backend::webview2)
        .withWinWebView2Options (
            juce::WebBrowserComponent::Options::WinWebView2{}
                .withUserDataFolder (userDataDir)
                .withBackgroundColour (juce::Colour (0xff0a0b0e)))
        .withNativeIntegrationEnabled()
        .withResourceProvider ([this] (const juce::String& url) { return handleResourceRequest (url); })
        .withNativeFunction ("setParam",
            [this] (const juce::Array<juce::var>& args, juce::WebBrowserComponent::NativeFunctionCompletion completion)
            {
                if (args.size() >= 2)
                {
                    const auto paramId = args[0].toString();
                    const float plainValue = static_cast<float> (static_cast<double> (args[1]));
                    if (auto* param = audioProcessor.apvts.getParameter (paramId))
                    {
                        param->beginChangeGesture();
                        param->setValueNotifyingHost (param->convertTo0to1 (plainValue));
                        param->endChangeGesture();
                    }
                }
                completion ({});
            })
        .withNativeFunction ("noteEvent",
            [this] (const juce::Array<juce::var>& args, juce::WebBrowserComponent::NativeFunctionCompletion completion)
            {
                if (args.size() >= 3)
                {
                    const bool isNoteOn = static_cast<int> (args[0]) != 0;
                    const int midiNote = static_cast<int> (args[1]);
                    const float velocity = static_cast<float> (static_cast<double> (args[2]));
                    audioProcessor.injectUiMidiNote (isNoteOn, midiNote, velocity);
                }
                completion ({});
            })
        .withNativeFunction ("setPreset",
            [this] (const juce::Array<juce::var>& args, juce::WebBrowserComponent::NativeFunctionCompletion completion)
            {
                if (args.size() >= 1)
                {
                    audioProcessor.applyPreset (static_cast<int> (args[0]));
                    pushParamUpdate();
                }
                completion ({});
            })
        .withNativeFunction ("requestState",
            [this] (const juce::Array<juce::var>&, juce::WebBrowserComponent::NativeFunctionCompletion completion)
            {
                pushParamUpdate();
                completion ({});
            });

    webView = std::make_unique<juce::WebBrowserComponent> (options);
    addAndMakeVisible (*webView);

    setResizable (true, true);
    setResizeLimits (760, 480, 1600, 1000);
    setSize (960, 600);
    webView->setBounds (getLocalBounds());

    webView->goToURL (juce::WebBrowserComponent::getResourceProviderRoot());

    startTimerHz (60);
}

MorphiusAudioProcessorEditor::~MorphiusAudioProcessorEditor()
{
    stopTimer();
    for (const auto* id : kParamIds)
        audioProcessor.apvts.removeParameterListener (id, this);
}

void MorphiusAudioProcessorEditor::paint (juce::Graphics& g)
{
    g.fillAll (juce::Colour (0xff0a0b0e));
}

void MorphiusAudioProcessorEditor::resized()
{
    if (webView != nullptr)
        webView->setBounds (getLocalBounds());
}

void MorphiusAudioProcessorEditor::parameterChanged (const juce::String&, float)
{
    paramsDirty.store (true, std::memory_order_relaxed);
}

void MorphiusAudioProcessorEditor::timerCallback()
{
    if (webView == nullptr)
        return;

    if (paramsDirty.exchange (false, std::memory_order_relaxed))
        pushParamUpdate();

    auto* obj = new juce::DynamicObject();
    obj->setProperty ("chestCharge", audioProcessor.telemetry.chestCharge.load (std::memory_order_relaxed));
    obj->setProperty ("mouthOpen",   audioProcessor.telemetry.mouthOpen.load (std::memory_order_relaxed));
    obj->setProperty ("notePulse",   audioProcessor.telemetry.notePulse.load (std::memory_order_relaxed));
    obj->setProperty ("headTilt",    audioProcessor.telemetry.headTilt.load (std::memory_order_relaxed));
    obj->setProperty ("anger",       audioProcessor.telemetry.anger.load (std::memory_order_relaxed));
    obj->setProperty ("activeNotes", audioProcessor.telemetry.activeNotes.load (std::memory_order_relaxed));
    obj->setProperty ("pitchWheel",  audioProcessor.livePitchWheel.load (std::memory_order_relaxed));
    obj->setProperty ("modWheel",    audioProcessor.liveModWheel.load (std::memory_order_relaxed));

    webView->emitEventIfBrowserIsVisible ("telemetry", juce::var (obj));
}

juce::var MorphiusAudioProcessorEditor::buildParamSnapshot() const
{
    auto* obj = new juce::DynamicObject();
    for (const auto* id : kParamIds)
    {
        if (auto* raw = audioProcessor.apvts.getRawParameterValue (id))
        {
            if (juce::String (id) == "monoLegato")
                obj->setProperty (id, raw->load (std::memory_order_relaxed) >= 0.5f);
            else
                obj->setProperty (id, raw->load (std::memory_order_relaxed));
        }
    }
    return juce::var (obj);
}

void MorphiusAudioProcessorEditor::pushParamUpdate()
{
    if (webView != nullptr)
        webView->emitEventIfBrowserIsVisible ("paramUpdate", buildParamSnapshot());
}

juce::File MorphiusAudioProcessorEditor::resolveUiDirectory() const
{
    const auto appFile = juce::File::getSpecialLocation (juce::File::currentApplicationFile);
    const std::array<juce::File, 6> candidates {
        // Standard VST3 bundle: DJ Morphius VST.vst3/Contents/Resources/ui
        appFile.getParentDirectory().getParentDirectory().getChildFile ("Resources").getChildFile ("ui"),
        // Bundle root if currentApplicationFile points to .vst3 directory
        appFile.getChildFile ("Contents").getChildFile ("Resources").getChildFile ("ui"),
        // Standalone exe: Resources/ui
        appFile.getParentDirectory().getChildFile ("Resources").getChildFile ("ui"),
        // Adjacent ui folder
        appFile.getParentDirectory().getChildFile ("ui"),
        // Windows standard VST3 location fallback
        juce::File ("C:\\Program Files\\Common Files\\VST3\\DJ Morphius VST.vst3\\Contents\\Resources\\ui"),
        // Development fallback
        juce::File::getCurrentWorkingDirectory().getChildFile ("ui").getChildFile ("dist")
    };

    for (const auto& dir : candidates)
    {
        if (dir.isDirectory() && dir.getChildFile ("index.html").existsAsFile())
            return dir;
    }

    return candidates[0];
}

std::optional<juce::WebBrowserComponent::Resource> MorphiusAudioProcessorEditor::handleResourceRequest (const juce::String& url) const
{
    auto cleanPath = url.upToFirstOccurrenceOf ("?", false, false)
                        .upToFirstOccurrenceOf ("#", false, false);

    while (cleanPath.startsWithChar ('/'))
        cleanPath = cleanPath.substring (1);

    if (cleanPath.isEmpty())
        cleanPath = "index.html";

    const auto file = uiRootDir.getChildFile (cleanPath);
    if (! file.isAChildOf (uiRootDir) || ! file.existsAsFile())
    {
        if (cleanPath == "index.html")
        {
            const juce::String msg = "<html><body style='background:#12151c;color:#eef;font-family:sans-serif;padding:24px'>"
                                     "<h2>DJ Morphius VST - UI resources not found</h2>"
                                     "<p>Checked folder: <code>" + uiRootDir.getFullPathName() + "</code></p>"
                                     "<p>App file: <code>" + juce::File::getSpecialLocation (juce::File::currentApplicationFile).getFullPathName() + "</code></p>"
                                     "</body></html>";
            const auto utf8 = msg.toRawUTF8();
            const auto len = std::strlen (utf8);
            const auto* bytes = reinterpret_cast<const std::byte*> (utf8);
            return juce::WebBrowserComponent::Resource { std::vector<std::byte> (bytes, bytes + len), "text/html" };
        }
        return std::nullopt;
    }

    juce::MemoryBlock data;
    if (! file.loadFileAsData (data))
        return std::nullopt;

    const auto* bytes = static_cast<const std::byte*> (data.getData());
    std::vector<std::byte> vec (bytes, bytes + data.getSize());
    return juce::WebBrowserComponent::Resource { std::move (vec), getMimeTypeForPath (cleanPath) };
}

