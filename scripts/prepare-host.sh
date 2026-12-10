#!/usr/bin/env bash
# Consume the independently published runtime contract; no source checkout or host build.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
IMAGE="$(sed -n 's/^overlay.image=//p' "$ROOT/host-contract.properties")"
[[ "$IMAGE" =~ ^ghcr.io/ai-specs/kestra-overlay@sha256:[0-9a-f]{64}$ ]] || { echo 'Invalid immutable host image contract' >&2; exit 1; }
AREA="$ROOT/.integration"
mkdir -p "$AREA"
docker pull "$IMAGE"
HOST_OWNER="rbac-host-extract-$$"
CONTAINER="$(docker create --label "owner=$HOST_OWNER" "$IMAGE")"
TEMP_DIR="$(mktemp -d "$AREA/host-extract.XXXXXX")"
cleanup() { while read -r container; do docker rm "$container" >/dev/null; done < <(docker ps -aq --filter "label=owner=$HOST_OWNER"); rm -rf "$TEMP_DIR"; }
trap cleanup EXIT
docker cp "$CONTAINER:/app/kestra" "$TEMP_DIR/host.jar"
python3 - "$TEMP_DIR/host.jar" "$IMAGE" "$TEMP_DIR/provenance.json" "$TEMP_DIR/ui-sdk" <<'PY'
import hashlib,json,pathlib,sys,zipfile,subprocess,re
path,image,output,sdk_output=sys.argv[1:]
sdk_hashes={}
# Check immutable public V2 signatures before replacing any local compilation input.
for contract,version in [('io.kestra.webserver.rbac.TypedAuthorization','CONTRACT_VERSION'),('io.kestra.core.models.NamespaceDomain','VERSION')]:
    signature=subprocess.check_output(['javap','-constants','-classpath',path,contract],text=True)
    assert re.search(r'public static final int '+version+r' = 2;',signature), 'Published V2 required: '+contract
    if contract.endswith('NamespaceDomain'):
        for field,value in [('MAX_TERMS',256),('MAX_SELECTORS',128),('MAX_IDS',256),('MAX_PAIRS',4096)]:
            assert f'public static final int {field} = {value};' in signature, 'Unexpected published domain limit: '+field
projection_signature=subprocess.check_output(['javap','-classpath',path,'io.kestra.webserver.oidc.ApplicationGroupProtocolProjectionV2'],text=True)
assert 'public default boolean supportsReadOnlyAuthorizationSnapshot();' in projection_signature, 'Published authorization snapshot opt-in required'
term_signature=subprocess.check_output(['javap','-classpath',path,'io.kestra.core.models.NamespaceDomain$Term'],text=True)
assert 'excludedSubtrees()' in term_signature and 'resourceIds()' in term_signature, 'Correlated exclusions and IDs required'
query_signature=subprocess.check_output(['javap','-classpath',path,'io.kestra.webserver.rbac.TypedAuthorization$QueryDomain'],text=True)
assert 'structured(io.kestra.core.models.NamespaceDomain, boolean, boolean)' in query_signature and 'effectiveDomain()' in query_signature, 'Structured query domain required'

with zipfile.ZipFile(path) as jar:
    names=set(jar.namelist())
    for name in ['RbacAuthorizer','RestAuthorizationResolver','McpAuthorizationResolver','TypedAuthorization','TypedAuthorizationResolver','AuthorizationEvaluationV1','AuthorizationEvaluationProviderV1','AuthorizationEvaluationProviderV2','AuthorizationUnavailableException']:
        assert f'io/kestra/webserver/rbac/{name}.class' in names, f'Missing host SPI: {name}'
    assert 'io/kestra/core/models/executions/Execution.class' in names
    for name in ['io/kestra/webserver/oidc/UserDirectoryV1.class','io/kestra/webserver/oidc/ApplicationGroupProtocolProjectionV1.class','io/kestra/webserver/oidc/OidcProtocolStateV1.class','io/kestra/webserver/oidc/OidcProtocolStateV1$PendingClient.class','io/kestra/webserver/oidc/IdentityLifecycleGuardV1.class','io/kestra/webserver/oidc/TrustedIdentityV1.class','io/kestra/webserver/ui/UiExtensionProviderV1.class','io/kestra/webserver/ui/UiExtensionDescriptorV1.class']:
        assert name in names, f'Missing management contract: {name}'
    for name in ['UserDirectoryV2','UserDirectoryV2$TemporaryUser','TrustedIdentityV2','IdentityLifecycleParticipantV1','IdentityLifecycleParticipantV1$Change','ClientCredentialsV1','ClientCredentialsV1$CredentialStatus','ClientCredentialsV1$IssuedCredential','ApplicationGroupProtocolProjectionV2','ApplicationGroupProtocolProjectionV2$Projection','ApplicationGroupProtocolProjectionV2$Result','OidcInitialAccountParticipantV1','OidcInitialAccountParticipantV1$InitialAccount']:
        entry='io/kestra/webserver/oidc/'+name+'.class'
        assert jar.namelist().count(entry)==1, f'Missing or duplicated published protocol: {name}'
    assert b'currentForAuthorization' in jar.read('io/kestra/webserver/oidc/TrustedIdentityV2.class'), 'Missing authorization identity entry'
    for name in ['ApplicationDirectoryV1','ApplicationGroupManagementV1']:
        assert not any(entry.startswith('io/kestra/webserver/oidc/'+name) for entry in names), f'Obsolete host business contract: {name}'
    prefix='META-INF/kestra/ui-sdk/v1/'
    required={'index.d.ts','contract.json','locales.mjs','check-translations.mjs','shadow-styles.mjs','README.md','shadow-overlays.mjs','shadow-overlays.d.mts','probe-matrix.mjs','probe-matrix.d.mts'}
    sdk_names={name.removeprefix(prefix) for name in names if name.startswith(prefix) and not name.endswith('/')}
    assert required.issubset(sdk_names), 'Incomplete published UI SDK'
    contract=json.loads(jar.read(prefix+'contract.json'))
    compatibility=contract.get('overlayCompatibility',{})
    assert compatibility.get('contractVersion')==1 and compatibility.get('status')=='supported', 'Published overlay compatibility required'
    assert compatibility.get('components')==['KsDrawer','KsDialog','KsSelect','KsFilter'], 'Unexpected overlay component contract'
    target=pathlib.Path(sdk_output)
    target.mkdir()
    for name in sorted(sdk_names):
        assert '/' not in name and name not in {'.','..'}, 'Unexpected UI SDK path'
        data=jar.read(prefix+name)
        (target/name).write_bytes(data)
        sdk_hashes[name]=hashlib.sha256(data).hexdigest()
with open(output,'w') as stream:
    json.dump({'image':image,'sha256':hashlib.sha256(open(path,'rb').read()).hexdigest(),'uiSdk':{'version':1,'files':sdk_hashes}},stream,indent=2)
    stream.write('\n')
PY
mv "$TEMP_DIR/host.jar" "$AREA/host-webserver.jar"
mv "$TEMP_DIR/provenance.json" "$AREA/host-provenance.json"
rm -rf "$AREA/ui-sdk"
mv "$TEMP_DIR/ui-sdk" "$AREA/ui-sdk"
printf '%s\n' 'kestraWebserverJar=.integration/host-webserver.jar' 'kestraHostModules=' > "$AREA/classpath.properties"
echo "Host contract extracted from $IMAGE"
