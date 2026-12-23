// SPDX-License-Identifier: AGPL-3.0-only
// Only the two default dialogs are used. SDK 58's pinned picker checks
// the Activity on the bridge thread, before Android runs the transaction.
const apply = require("./native-source");
const root = "@react-native-community/datetimepicker/android/src/main/java/com/reactcommunity/rndatetimepicker/";

function guardDialog(source) {
    return source.replace(
        "    FragmentActivity activity = (FragmentActivity) getCurrentActivity();\n    dismissDialog(activity, NAME, promise);",
        '    UiThreadUtil.runOnUiThread(() -> {\n' +
        '      android.app.Activity current = getReactApplicationContext().getCurrentActivity();\n' +
        '      if (!(current instanceof FragmentActivity) || current.isDestroyed()) {\n' +
        '        promise.resolve(false);\n' +
        '        return;\n' +
        '      }\n' +
        '      dismissDialog((FragmentActivity) current, NAME, promise);\n' +
        '    });',
    ).replace(
        /    FragmentActivity activity = \(FragmentActivity\) getCurrentActivity\(\);[\s\S]+?    UiThreadUtil\.runOnUiThread\(\(\) -> \{/,
        '    android.app.Activity activity = getReactApplicationContext().getCurrentActivity();\n' +
        '    UiThreadUtil.runOnUiThread(() -> {\n' +
        '      if (!(activity instanceof FragmentActivity) || activity.isFinishing() || activity.isDestroyed()\n' +
        '          || activity != getReactApplicationContext().getCurrentActivity()) {\n' +
        '        promise.reject(RNConstants.ERROR_NO_ACTIVITY, "Picker activity unavailable");\n' +
        '        return;\n' +
        '      }\n' +
        '      FragmentManager fragmentManager = ((FragmentActivity) activity).getSupportFragmentManager();\n' +
        '      if (fragmentManager.isDestroyed() || fragmentManager.isStateSaved()) {\n' +
        '        promise.reject(RNConstants.ERROR_NO_ACTIVITY, "Picker activity suspended");\n' +
        '        return;\n' +
        '      }',
    ).replace(
        "        oldFragment.update(arguments);",
        // An existing fragment owns a different JS promise. Updating it
        // would leave this one unsettled even after the user chose a date.
        '        oldFragment.dismissAllowingStateLoss();\n' +
        '        promise.reject(RNConstants.ERROR_NO_ACTIVITY, "Dismissed previous picker");',
    ).replace(
        "      fragment.show(fragmentManager, NAME);",
        '      try {\n' +
        '        fragment.showNow(fragmentManager, NAME);\n' +
        '      } catch (IllegalStateException | android.view.WindowManager.BadTokenException error) {\n' +
        '        promise.reject(RNConstants.ERROR_NO_ACTIVITY, error);\n' +
        '      }',
    );
}

function guardDocument(source) {
    return source.replace("      appContext.throwingActivity.startActivityForResult(intent, OPEN_DOCUMENT_CODE)",
        "      try {\n" +
        "        appContext.throwingActivity.startActivityForResult(intent, OPEN_DOCUMENT_CODE)\n" +
        "      } catch (error: Exception) {\n" +
        "        pendingPromise = null\n" +
        "        throw error\n" +
        "      }");
}

function patch() {
    apply(root + "DatePickerModule.java",
        "26bd03ee07a495393e73121d552d225f234e9c7cefbefc4d3654c7722c982519",
        "80b3f8337b6be464699dfc0fc44f2e49682ba8ee668d2203c801263e02dbcdc1", guardDialog);
    apply(root + "TimePickerModule.java",
        "e93ab32ed7fd66a35744d430fec7179fde10323c4322e6bc6e5ae31b29c5b0cd",
        "cb554911fe339e67cd2b5b7a894b37c9d9cbc927b178dc503bdb28b86aba2cca", guardDialog);
    apply("expo-document-picker/android/src/main/java/expo/modules/documentpicker/DocumentPickerModule.kt",
        "44ee81e50236bd931bcbbd537d1445a7d315587540a0e347dbfcb9927bb738b4",
        "a3df5f199ec485682f723edef5b696e61ba628a2e5ca2a4c515ca142d5191946", guardDocument);
}

if (require.main === module) patch();
module.exports = { guardDialog, guardDocument, root };
