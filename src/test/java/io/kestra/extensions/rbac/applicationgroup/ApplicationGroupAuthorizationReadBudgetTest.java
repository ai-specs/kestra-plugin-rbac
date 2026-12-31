package io.kestra.extensions.rbac.applicationgroup;

import io.kestra.extensions.rbac.ApplicationGroupRuntimePolicies;
import io.kestra.extensions.rbac.store.ApplicationGroupDirectoryStore;
import io.kestra.extensions.rbac.store.ApplicationGroupPolicyStore;
import io.kestra.webserver.oidc.OidcProtocolStateV1;
import io.kestra.webserver.oidc.TrustedIdentityV1;
import org.junit.jupiter.api.Test;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import javax.sql.DataSource;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static io.kestra.extensions.rbac.applicationgroup.ApplicationGroupDirectory.*;
import static io.kestra.extensions.rbac.applicationgroup.TestApplicationFactory.application;

/**
 * Read budget of one ordinary authorization, declared in docs/authorization-flow.md before implementation
 * (management plan §5: at most one current-revision query per boundary, no per-grant or per-operation round
 * trips). The budget is proven, not timed: directory statements and protocol lookups are counted once for a
 * directory with one unrelated group and once with fifty, and both counts must be identical. The p95 of the
 * declared budget is measured and reported; it is enforced only when {@code -Drbac.readBudget.p95Ms} is set,
 * because shared CI runners cannot time a 50 ms budget without flaking.
 */
class ApplicationGroupAuthorizationReadBudgetTest {
    private static final String ISSUER="https://issuer.example";
    private static final int DECLARED_UNRELATED_GROUPS=50;
    private static final long DEFAULT_P95_CEILING_MS=500;

    /** Counts every statement prepared on every connection handed out by the wrapped source. */
    private static final class Counting {
        final AtomicInteger statements=new AtomicInteger();
        DataSource wrap(DataSource delegate) {
            return (DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(proxy,method,args)->{
                // For a no-argument method the handler receives args == null, not an empty array.
                if(method.getName().equals("getConnection") && (args==null || args.length==0)) {
                    var connection=(Connection)method.invoke(delegate,args);return count(connection);
                }
                return rethrow(method,delegate,args);
            });
        }
        Connection count(Connection delegate) {
            return (Connection)Proxy.newProxyInstance(Connection.class.getClassLoader(),new Class<?>[]{Connection.class},(proxy,method,args)->{
                String name=method.getName();
                if(name.equals("prepareStatement")||name.equals("createStatement"))statements.incrementAndGet();
                return rethrow(method,delegate,args);
            });
        }
        private static Object rethrow(java.lang.reflect.Method method,Object target,Object[] args)throws Throwable {
            try{return method.invoke(target,args);}catch(InvocationTargetException failure){throw failure.getCause();}
        }
    }

    /** Same shape as ApplicationGroupDirectoryServiceTest.Fixture, plus unrelated groups and statement counting. */
    private static final class Fixture {
        final Counting counting=new Counting();
        final DataSource source;
        final OidcProtocolStateV1 protocol=mock(OidcProtocolStateV1.class);
        final ApplicationGroupDirectoryStore store;
        final ApplicationGroupDirectoryService service;
        final ApplicationGroupRuntimePolicies runtime;
        Fixture(int unrelatedGroups)throws Exception {
            var jdbc=System.getenv("RBAC_STORE_TEST_JDBC");
            DataSource raw;
            if(jdbc!=null && !jdbc.isBlank()) {
                var database=new org.postgresql.ds.PGSimpleDataSource();database.setURL(jdbc);
                database.setUser(System.getenv().getOrDefault("RBAC_STORE_TEST_USER","postgres"));
                database.setPassword(System.getenv().getOrDefault("RBAC_STORE_TEST_PASSWORD","policy-test-only"));
                String schema="read_budget_"+java.util.UUID.randomUUID().toString().replace("-","");
                try(var connection=database.getConnection();var statement=connection.createStatement()){statement.execute("CREATE SCHEMA "+schema);}
                database.setCurrentSchema(schema);raw=database;
            } else {
                var database=new org.h2.jdbcx.JdbcDataSource();database.setURL("jdbc:h2:mem:read_budget_"+java.util.UUID.randomUUID()+";MODE=PostgreSQL;DB_CLOSE_DELAY=-1");raw=database;
            }
            source=counting.wrap(raw);
            doAnswer(call->{
                Connection connection=call.getArgument(0);
                if("PostgreSQL".equals(connection.getMetaData().getDatabaseProductName()))
                    try(var statement=connection.createStatement()){statement.execute("SELECT pg_advisory_xact_lock(1380073797)");}
                return null;
            }).when(protocol).lockSecurityState(any());
            ApplicationGroupDirectoryStore.ConnectionGuard guard=connection->{
                assertFalse(connection.getAutoCommit());assertEquals(Connection.TRANSACTION_READ_COMMITTED,connection.getTransactionIsolation());
                protocol.lockSecurityState(connection);
            };
            var postgres=jdbc!=null&&!jdbc.isBlank();
            store=postgres?ApplicationGroupDirectoryStore.postgresAuthorizationSnapshots(source,guard):new ApplicationGroupDirectoryStore(source,guard);
            store.initializeSchema();
            var all=Set.of("manager","policy-manager","reader");
            var identity=new ApplicationGroupPolicy.ScopeDefinition("Identity manager",true,List.of(),List.of(new ApplicationGroupPolicy.ManagementGrant(
                ApplicationGroupPolicy.ManagementDomain.IDENTITY,Set.of(ApplicationGroupPolicy.ManagementAction.READ,ApplicationGroupPolicy.ManagementAction.MANAGE))));
            var policy=new ApplicationGroupPolicy.ScopeDefinition("Policy manager",true,List.of(),List.of(new ApplicationGroupPolicy.ManagementGrant(
                ApplicationGroupPolicy.ManagementDomain.LOCAL_POLICY,Set.of(ApplicationGroupPolicy.ManagementAction.READ,ApplicationGroupPolicy.ManagementAction.MANAGE))));
            store.initializeBuiltin(new Snapshot(new Group("group","Group",true,1,1),
                List.of(new Scope("manager","Identity manager","",1),new Scope("policy-manager","Policy manager","",1),new Scope("reader","Reader","",1)),
                List.of(TestApplicationFactory.withPolicy(TestApplicationFactory.application("ui",true,Set.of("ui"),all,1),Map.of("manager",identity,"policy-manager",policy))),
                List.of(new UserGrant(ISSUER,"first",all,1),new UserGrant(ISSUER,"second",all,1))));
            var policies=new ApplicationGroupPolicyStore(source,new ApplicationGroupPolicyParser(),guard);policies.initializeSchema();
            var document=new ApplicationGroupPolicy(2,Map.of("group",new ApplicationGroupPolicy.ApplicationGroup(ISSUER,Set.of("ui"),true,Map.of("manager",identity,"policy-manager",policy))));
            policies.initialize(new ApplicationGroupPolicyParser().canonicalJson(document).getBytes(java.nio.charset.StandardCharsets.UTF_8),"installer");
            // Unrelated groups: an external application and a grant each, never the login client (the store rejects one
            // client registration in two groups), so none of them can serve an ordinary login.
            for(int index=0;index<unrelatedGroups;index++)
                store.create(new Snapshot(new Group("unrelated-"+index,"Unrelated "+index,true,1,1),List.of(),
                    List.of(application("client-"+index,true,Set.of("audience-"+index),Set.of(),1)),
                    List.of(new UserGrant(ISSUER,"subject-"+index,Set.of(),1))));
            when(protocol.client(any(),eq(ISSUER),eq("ui"))).thenReturn(Optional.of(new OidcProtocolStateV1.Client(ISSUER,"ui",true,Set.of("openid","kestra:application-group-scopes"),true)));
            when(protocol.client(any(),eq(ISSUER),argThat(id->!"ui".equals(id)))).thenReturn(Optional.empty());
            when(protocol.account(any(),eq(ISSUER),anyString())).thenAnswer(call->{
                String subject=call.getArgument(2);
                return "first".equals(subject)||"second".equals(subject)?Optional.of(new OidcProtocolStateV1.Account(ISSUER,subject,true,true,0)):Optional.empty();
            });
            service=new ApplicationGroupDirectoryService(store,policies,protocol,ISSUER,"ui");
            runtime=new ApplicationGroupRuntimePolicies(service,mock(TrustedIdentityV1.class));
        }
        TrustedIdentityV1.Identity loginIdentity() {
            return new TrustedIdentityV1.Identity(1,ISSUER,"first","ui",Set.of("ui"),"main","group",Set.of(),Set.of("reader"),0,1,1);
        }
        String backend()throws SQLException {
            try(var connection=source.getConnection()){return connection.getMetaData().getDatabaseProductName();}
        }
    }

    /** One measured ordinary authorization; the first open warms schema statements and class loading. */
    private static Measurement measure(Fixture fixture) {
        try(var ignored=fixture.runtime.open(fixture.loginIdentity(),"main")) { }
        clearInvocations(fixture.protocol);
        int before=fixture.counting.statements.get();
        long started=System.nanoTime();
        try(var context=fixture.runtime.open(fixture.loginIdentity(),"main")) {
            assertTrue(context.directoryBoundary("group").isPresent(),"the identity's own group keeps its boundary");
            long elapsedNanos=System.nanoTime()-started;
            int clientLookups=(int)mockingDetails(fixture.protocol).getInvocations().stream().filter(call->call.getMethod().getName().equals("client")).count();
            int accountLookups=(int)mockingDetails(fixture.protocol).getInvocations().stream().filter(call->call.getMethod().getName().equals("account")).count();
            return new Measurement(fixture.counting.statements.get()-before,clientLookups,accountLookups,elapsedNanos/1_000_000.0,context.directories().keySet());
        }
    }
    private record Measurement(int directoryStatements,int clientLookups,int accountLookups,double elapsedMs,Set<String> projectedGroups) { }

    @Test void oneAuthorizationCostsTheSameRegardlessOfUnrelatedGroups()throws Exception {
        var single=new Fixture(1);var fifty=new Fixture(DECLARED_UNRELATED_GROUPS);
        assertEquals(single.backend(),fifty.backend());
        var a=measure(single);var b=measure(fifty);
        System.out.println("Read budget backend="+single.backend()+" groups=1 statements="+a.directoryStatements()+" client="+a.clientLookups()+" account="+a.accountLookups()
            +" | groups="+(DECLARED_UNRELATED_GROUPS+1)+" statements="+b.directoryStatements()+" client="+b.clientLookups()+" account="+b.accountLookups());
        assertEquals(a.directoryStatements(),b.directoryStatements(),"directory statements must not grow with unrelated groups");
        assertEquals(a.clientLookups,b.clientLookups(),"protocol client lookups must not grow with unrelated groups");
        assertEquals(a.accountLookups,b.accountLookups(),"protocol account lookups must not grow with unrelated groups");
        // One read of the catalog, the builtin group id and the catalog revision: nothing else touches the directory.
        assertEquals(3,a.directoryStatements(),"one boundary reads the catalog, the builtin group id and the revision exactly once");
        assertEquals(2,a.clientLookups(),"the identity's client and the login client registration, once each");
        assertEquals(3,a.accountLookups(),"the identity and the two grants of the only group holding the login client");
        assertEquals(a.projectedGroups,b.projectedGroups,"unrelated groups are not projected into the identity's context");
        assertEquals(Set.of("group"),b.projectedGroups);
    }

    @Test void declaredLatencyBudgetIsMeasured()throws Exception {
        var fixture=new Fixture(DECLARED_UNRELATED_GROUPS);
        long[] samples=new long[300];
        for(int index=0;index<samples.length;index++) {
            clearInvocations(fixture.protocol);
            long started=System.nanoTime();
            try(var context=fixture.runtime.open(fixture.loginIdentity(),"main")) { assertNotNull(context.identity()); }
            samples[index]=System.nanoTime()-started;
        }
        java.util.Arrays.sort(samples);
        double p50=samples[samples.length/2]/1_000_000.0,p95=samples[(int)(samples.length*0.95)]/1_000_000.0,max=samples[samples.length-1]/1_000_000.0;
        long ceiling=Long.getLong("rbac.readBudget.p95Ms",DEFAULT_P95_CEILING_MS);
        System.out.println("Read budget p95 backend="+fixture.backend()+" groups="+(DECLARED_UNRELATED_GROUPS+1)+" n="+samples.length
            +" p50="+p50+"ms p95="+p95+"ms max="+max+"ms ceiling="+ceiling+"ms");
        assertTrue(p95<=ceiling,"p95 "+p95+" ms exceeds the "+ceiling+" ms ceiling");
    }
}
