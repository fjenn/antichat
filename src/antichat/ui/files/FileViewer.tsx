/**
 * A file on the whole screen, inside the app: a page as it looks in a
 * browser, a spreadsheet as a table one can read, and the text of a Word or
 * PowerPoint file on a phone without an app that opens it.
 *
 * The web view is closed off: no network (a policy in front of the page), no
 * way to another address, no files, no cookies or storage, and no channel to
 * the app.
 */
import React, {useMemo, useRef} from 'react';
import {Modal, Platform, View} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {StyleSheet, useUnistyles} from 'react-native-unistyles';
import {WebView} from 'react-native-webview';

import {readingPage, safePage, viewKindOf} from '../../engine/documents/view';
import {useT} from '../../locales';
import type {FilePreview} from '../chat/chatUi';
import {Button, IconButton, Text} from '../primitives';
import {openInAppBrowser} from '../settings/openLink';

const NOWHERE = 'about:blank';

export function FileViewer({
  preview,
  onClose,
}: {
  preview: FilePreview | null;
  onClose: () => void;
}) {
  const t = useT();
  const {theme} = useUnistyles();
  const touched = useRef(0);
  const kind = viewKindOf(preview?.name ?? '');
  const html = useMemo(
    () =>
      !preview
        ? ''
        : kind === 'page'
          ? safePage(preview.text)
          : readingPage(preview.text, kind, theme.dark),
    [preview, kind, theme.dark],
  );

  // On an iPhone a page goes on behind the home bar, like in a browser.
  const bare =
    kind === 'page' ||
    kind === 'sheet' ||
    kind === 'plain' ||
    /\.(?:md|markdown)$/i.test(preview?.name ?? '');
  const runsOut = Platform.OS === 'ios' && !preview?.layout && bare;

  return (
    <Modal
      visible={!!preview}
      animationType="slide"
      onRequestClose={onClose}
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape']}>
      {preview ? (
        // A modal has a window of its own and does not know the insets.
        <SafeAreaProvider>
          <SafeAreaView
            style={styles.root}
            edges={runsOut ? ['top', 'left', 'right'] : undefined}
            testID="file-preview">
            <View style={styles.bar}>
              <IconButton
                testID="file-preview-close"
                icon="close"
                accessibilityLabel={t('common.close')}
                onPress={onClose}
              />
              <Text
                variant="bodyStrong"
                numberOfLines={1}
                ellipsizeMode="middle"
                style={styles.name}>
                {preview.name}
              </Text>
              <IconButton
                testID="file-preview-share"
                icon="share"
                accessibilityLabel={t('files.share')}
                onPress={preview.share}
              />
            </View>
            <View
              style={styles.page}
              onTouchStart={() => {
                touched.current = Date.now();
              }}>
              <WebView
                testID="file-preview-page"
                source={{html, baseUrl: NOWHERE}}
                originWhitelist={['*']}
                onShouldStartLoadWithRequest={({url}) => {
                  if (url === NOWHERE || url.startsWith(`${NOWHERE}#`)) {
                    return true;
                  }
                  // A link that was tapped opens in the browser, like in a
                  // chat. The page cannot go anywhere by itself.
                  if (
                    /^https?:\/\//i.test(url) &&
                    Date.now() - touched.current < 1500
                  ) {
                    touched.current = 0;
                    openInAppBrowser(url).catch(() => {});
                  }
                  return false;
                }}
                javaScriptEnabled={kind === 'page'}
                javaScriptCanOpenWindowsAutomatically={false}
                domStorageEnabled={false}
                allowFileAccess={false}
                allowFileAccessFromFileURLs={false}
                allowUniversalAccessFromFileURLs={false}
                geolocationEnabled={false}
                thirdPartyCookiesEnabled={false}
                sharedCookiesEnabled={false}
                setSupportMultipleWindows={false}
                mixedContentMode="never"
                incognito
                cacheEnabled={false}
                setBuiltInZoomControls
                contentInsetAdjustmentBehavior="automatic"
                setDisplayZoomControls={false}
                style={kind === 'page' ? styles.paper : styles.web}
              />
            </View>
            {preview.layout ? (
              <View style={styles.foot}>
                <Text
                  variant="footnote"
                  color="textSecondary"
                  style={styles.words}>
                  {t(
                    kind === 'sheet' ? 'files.valuesNote' : 'files.layoutNote',
                  )}
                </Text>
                <Button
                  testID="file-preview-layout"
                  label={t('files.layout')}
                  variant="secondary"
                  onPress={preview.layout}
                />
              </View>
            ) : bare ? null : (
              <View style={styles.foot}>
                <Text
                  variant="footnote"
                  color="textSecondary"
                  style={styles.words}>
                  {t(
                    kind === 'slides'
                      ? 'files.previewNoteSlides'
                      : 'files.previewNote',
                  )}
                </Text>
              </View>
            )}
          </SafeAreaView>
        </SafeAreaProvider>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create(theme => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  name: {
    flex: 1,
    textAlign: 'center',
  },
  page: {
    flex: 1,
  },
  web: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  // A page without a colour of its own is black on white, as in a browser.
  paper: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
  },
  words: {
    flex: 1,
  },
}));
